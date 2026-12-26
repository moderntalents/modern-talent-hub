# Sharing links for coaches

Coaches can send people straight to their profile, to one published activity or to one published lesson:

- `https://www.moderntalenthub.online/coach/<id>`
- `https://www.moderntalenthub.online/activity/<id>`
- `https://www.moderntalenthub.online/lesson/<id>`

The id never changes, so a link keeps working after a name or title is edited. Unpublishing an activity or lesson makes its
link say "not available"; publishing it again brings it back.

## What visitors see without logging in

| | Shown | Never shown |
|---|---|---|
| Coach | name, photo, Coach/Teacher, specialty, bio, published activities and their prices, published lessons with their subjects and prices | phone, email, wallet, payout details, drafts, students |
| Activity | title, category, level, ages, description, price, the coach's name, photo and specialty | location, class times, live class, file names and files, students |
| Lesson | title, subject, description, price, the teacher's name, photo and specialty | video, web links typed in the text, file names and files, homework, live class, students |

- A coach is public only if approved, through the age check, and with something published (the rule students already have).
- An activity or lesson is public only while published, and only if its coach or teacher is approved and through the age check.
- Phone numbers and emails typed into a bio, title or description are replaced with "(contact hidden)". Addresses, class
  times and names typed there are not, and the share box tells coaches so.
- Web links typed into a lesson's title or description are replaced with "(link hidden)", because lesson videos need a login.
- A lesson whose teacher closed their account stays in the app for students but has no public page.
- All of this is decided in one file, `lib/share/service.ts`. To show anything more, add it there and to the tests.
- The pages ask search engines not to list them.

There is no database change. Love, Follow, enrolling and paying still happen only on the existing student pages, with
their existing checks. The public pages have no such action of their own: their buttons lead to the login page.

## Coming back after login

The shared page travels as `?next=` through login, signup, the age check and the waiting page. Google sign-in leaves the
site, so a 30-minute cookie (`mth-return`) holds the address meanwhile. Only `/coach/<id>`, `/activity/<id>` and
`/lesson/<id>` are accepted (`sharedPath` in `lib/share/rules.ts`), so a crafted link can't send anyone anywhere else.

## Limitation: under-18s who need a parent or guardian's approval

An under-18 can't love, follow or enrol until a parent or guardian approves the account by email. That can take days, so
the app can't always bring them back by itself:

| Situation | What happens |
|---|---|
| Adult, or under-18 already approved | Goes straight to the coach, activity or lesson after login |
| New under-18, just registered | Comes back to the shared page, which says approval is needed and to keep the link |
| Approved while the waiting page is still open | "They approved — check again" goes to the shared page |
| Approved later, or on another device | Lands on the normal dashboard. They open the shared link again, and it then works fully |
| Declined | The account can't be used. The shared page can still be read, like any visitor |

Remembering the page until approval would mean storing it with the child's account, which needs a database change.

## Other limits

- WhatsApp and Facebook keep their own copy of a preview, so an old title or picture can stay for a while.
- Instagram captions can't hold a link that can be tapped. Use the bio, a story or a message.
- Shared links open in the phone's browser, not in the Android app.
- Staging is behind a Vercel login, so WhatsApp and Facebook can't read its previews.
