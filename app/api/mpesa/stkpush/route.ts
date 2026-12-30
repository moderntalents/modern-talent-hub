import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  initiateStkPush,
  StkAmbiguousError,
  validatePaymentAmount,
  TRANSACTION_DESC_MAX_LENGTH,
} from "@/lib/mpesa";
import { mpesaConfigProblems } from "@/lib/mpesa-config";
import { settleEarlierPayment } from "@/lib/mpesa-payments";
import { normalizeKenyanPhone as normalizePhone } from "@/lib/phone";
import { isCurrent } from "@/lib/enrolment";
import { arePaymentsEnabled } from "@/lib/settings";
import { AGE_GATE_MESSAGE, isAgeCleared } from "@/lib/age-gate";
import { isUuid } from "@/lib/messages/rules";
import { friendlyHubError } from "@/lib/hubs/rules";
import { call } from "@/lib/hubs/service";

const PAYMENT_IN_PROGRESS =
  "We're still confirming your last payment request. Check your phone, or try again in a minute. " +
  "If M-Pesa already took the money, don't pay again; contact support.";

const PAYMENT_NOT_SENT =
  "M-Pesa couldn't send the payment request. You haven't been charged. Check the phone number and try again, or contact support.";

// A student pays for one activity ({ activityId }), one lesson ({ lessonId }) or one hub ({ hubId }). Everything after the
// price is the same.
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  if (!(await isAgeCleared(user.id))) {
    return NextResponse.json({ error: AGE_GATE_MESSAGE }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const lessonId: string | undefined = body?.lessonId;
  const activityId: string | undefined = body?.activityId;
  const hubId: string | undefined = body?.hubId;
  const phoneInput: string | undefined = body?.phoneNumber;
  const noun = lessonId ? "lesson" : hubId ? "listing" : "activity";

  try {
    if (!(await arePaymentsEnabled())) {
      return NextResponse.json(
        { error: `Payments are opening soon. You can't pay for this ${noun} yet.` },
        { status: 403 },
      );
    }
  } catch (err) {
    console.error("[stkpush] payments setting lookup failed:", err);
    return NextResponse.json({ error: "Could not check payment settings. Try again shortly." }, { status: 500 });
  }

  // Fail closed: with a wrong setting a student could pay and we would never hear about it.
  const problems = mpesaConfigProblems();
  if (problems.length > 0) {
    console.error(`[stkpush] M-Pesa settings missing or wrong: ${problems.join(", ")}`);
    return NextResponse.json(
      { error: "M-Pesa payments aren't available right now. You haven't been charged." },
      { status: 503 },
    );
  }

  if ([activityId, lessonId, hubId].filter(Boolean).length !== 1 || !phoneInput) {
    return NextResponse.json(
      { error: "phoneNumber and either activityId, lessonId or hubId are required." },
      { status: 400 },
    );
  }

  const phoneNumber = normalizePhone(phoneInput);
  if (!phoneNumber) {
    return NextResponse.json(
      { error: "Enter a valid Kenyan phone number, e.g. 0712 345 678." },
      { status: 400 },
    );
  }

  // A student can't read a priced lesson before paying for it, so the server reads its price for them.
  const { data: item, error: itemError } = hubId
    ? await payableHub(user.id, hubId)
    : lessonId
    ? await createAdminClient().from("lessons").select("id, teacher_id, title, price, status").eq("id", lessonId).single()
    : await supabase.from("activities").select("id, teacher_id, title, price, status").eq("id", activityId!).single();

  if (itemError || !item) {
    return NextResponse.json({ error: hubId && itemError ? itemError.message : `${lessonId ? "Lesson" : hubId ? "Listing" : "Activity"} not found.` }, { status: 404 });
  }
  // A lesson whose teacher closed their account has nobody to pay.
  const teacherId = item.teacher_id;
  if (item.status !== "published" || !teacherId) {
    return NextResponse.json({ error: `This ${noun} is not available.` }, { status: 400 });
  }
  if (item.price <= 0) {
    return NextResponse.json(
      { error: lessonId || hubId ? `This ${noun} is free, so there is nothing to pay.` : "This activity is free — use the enrol action instead of paying." },
      { status: 400 },
    );
  }

  // Fail closed on a bad price rather than letting an invalid amount reach
  // Daraja (or get silently rounded): this is money, not a display value.
  try {
    validatePaymentAmount(item.price);
  } catch (err) {
    console.error(`[stkpush] ${noun} ${item.id} has an invalid price (${item.price}):`, err);
    return NextResponse.json(
      { error: `This ${noun}'s price is invalid. Please contact support.` },
      { status: 500 },
    );
  }

  // One enrolment row per student and activity (or lesson). An existing one is reused exactly as it is (only a completed
  // payment may change it), so paying again after a failed attempt works and can't undo an active enrolment.
  const itemColumn = lessonId ? "lesson_id" : hubId ? "hub_id" : "activity_id";
  const { error: createError } = await supabase.from("subscriptions").upsert(
    {
      student_id: user.id,
      ...(lessonId ? { lesson_id: item.id } : hubId ? { hub_id: item.id } : { activity_id: item.id }),
      teacher_id: teacherId,
      status: "pending_payment",
    },
    { onConflict: `student_id,${itemColumn}`, ignoreDuplicates: true },
  );
  const { data: subscription, error: subError } = await supabase
    .from("subscriptions")
    .select("id, status, current_period_end")
    .eq("student_id", user.id)
    .eq(itemColumn, item.id)
    .maybeSingle();

  if (createError || subError || !subscription) {
    console.error("[stkpush] could not prepare the enrolment:", (createError ?? subError)?.message ?? "not found");
    return NextResponse.json({ error: "Could not start the payment. Please try again." }, { status: 500 });
  }
  if (isCurrent(subscription)) {
    return NextResponse.json({ error: `You're already enrolled in this ${noun}.` }, { status: 409 });
  }

  // payment_transactions has no client-facing RLS write policy at all — every
  // row is created and mutated exclusively through this trusted server code
  // path (using the service role), never by the signed-in user's own session,
  // so a payment's existence and amount can never be forged from the browser.
  const admin = createAdminClient();

  try {
    const earlier = await settleEarlierPayment(admin, subscription.id);
    if (earlier.state === "paid") {
      return NextResponse.json({
        message: "Your earlier payment went through, so you haven't been charged again.",
        transactionId: earlier.paymentId,
      });
    }
    if (earlier.state === "review") {
      return NextResponse.json(
        { error: "Your last payment is being checked. Please contact support before paying again." },
        { status: 409 },
      );
    }
    if (earlier.state === "waiting") {
      // With the id, the page goes on watching that payment.
      return NextResponse.json({ error: PAYMENT_IN_PROGRESS, transactionId: earlier.paymentId }, { status: 409 });
    }
  } catch (err) {
    console.error("[stkpush] earlier payment check failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Could not start the payment. Please try again." }, { status: 500 });
  }

  const { data: transaction, error: txError } = await admin
    .from("payment_transactions")
    .insert({
      subscription_id: subscription.id,
      student_id: user.id,
      teacher_id: teacherId,
      amount: item.price,
      provider: "mpesa",
      status: "pending",
      // Recorded so the callback can later verify the payer's phone matches
      // the number the STK prompt was actually sent to.
      phone: phoneNumber,
      // From here on the prompt may reach the phone, so losing Safaricom's reply never counts as "not sent".
      prompt_requested_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (txError || !transaction) {
    // A double click or second tab got here first: the database allows one pending payment per enrolment.
    if (txError?.code === "23505") return NextResponse.json({ error: PAYMENT_IN_PROGRESS }, { status: 409 });
    console.error("[stkpush] could not record the payment:", txError?.message);
    return NextResponse.json({ error: "Could not start the payment. Please try again." }, { status: 500 });
  }

  try {
    const stk = await initiateStkPush({
      phoneNumber,
      amount: item.price,
      accountReference: `MTH-${item.id.slice(0, 8)}`,
      // The title is free text with no length limit in the app; Daraja's
      // TransactionDesc is capped, so it's truncated here rather than left to
      // fail the STK push for any activity with a longer title.
      transactionDesc: item.title.slice(0, TRANSACTION_DESC_MAX_LENGTH),
      paymentId: transaction.id,
    });

    const { error: linkError } = await admin
      .from("payment_transactions")
      .update({ checkout_request_id: stk.checkoutRequestId, merchant_request_id: stk.merchantRequestId })
      .eq("id", transaction.id);
    if (linkError) {
      // The callback still finds this payment by its own address; only status checks need this id.
      console.error(
        `[stkpush] STK sent but could not store its request id for payment ${transaction.id}:`,
        linkError.message,
      );
    }

    return NextResponse.json({
      message: "Check your phone and enter your M-Pesa PIN to complete payment.",
      checkoutRequestId: stk.checkoutRequestId,
      transactionId: transaction.id,
    });
  } catch (err) {
    if (err instanceof StkAmbiguousError) {
      // Left pending: the callback can still settle it, and no second prompt goes out until it is settled.
      console.error(`[stkpush] no clear answer from Safaricom for payment ${transaction.id}:`, err.message);
      return NextResponse.json({ error: PAYMENT_IN_PROGRESS, transactionId: transaction.id }, { status: 502 });
    }
    console.error(`[stkpush] no prompt was sent for payment ${transaction.id}:`, err instanceof Error ? err.message : err);
    await admin.from("payment_transactions").update({ status: "failed" }).eq("id", transaction.id);

    return NextResponse.json({ error: PAYMENT_NOT_SENT }, { status: 502 });
  }
}

/** A hub this person has joined and may pay for now: old enough, a guardian's yes if under 18, accepted by the organiser. */
async function payableHub(userId: string, hubId: string) {
  type Item = { id: string; teacher_id: string; title: string; price: number; status: string };
  if (!isUuid(hubId)) return { data: null, error: null };
  try {
    return { data: await call<Item>(createAdminClient(), "hub_payment_item", { p_user: userId, p_hub: hubId }), error: null };
  } catch (err) {
    return { data: null, error: { message: friendlyHubError(err instanceof Error ? err.message : "") } };
  }
}
