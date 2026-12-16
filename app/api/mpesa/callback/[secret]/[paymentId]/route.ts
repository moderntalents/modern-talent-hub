// The same callback, at the address we give Safaricom for one particular payment (callbackUrlFor in
// lib/mpesa-config.ts), so a confirmation finds its payment even if Safaricom's reply to our request was lost.
export { POST } from "../route";
