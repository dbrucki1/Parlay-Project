import { timingSafeEqual } from "node:crypto";

export function isCronAuthorized(request: Request, secret: string) {
    const expected = Buffer.from("Bearer " + secret);
    const supplied = Buffer.from(request.headers.get("authorization") ?? "");
    return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}
