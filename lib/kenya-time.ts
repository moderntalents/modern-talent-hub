// The server's clock is UTC, three hours behind Kenya. Anything shown to a
// person must name the time zone, or late-evening payments show the wrong day.
const KENYA = { timeZone: "Africa/Nairobi" } as const;

export const kenyaDateTime = (iso: string) => new Date(iso).toLocaleString("en-KE", KENYA);

export const kenyaDate = (iso: string) => new Date(iso).toLocaleDateString("en-KE", KENYA);
