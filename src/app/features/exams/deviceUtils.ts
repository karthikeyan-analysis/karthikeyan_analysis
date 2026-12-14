/**
 * True for phones and tablets (including iPadOS, which reports itself as a Mac
 * but has a touch screen). Used by "Laptop CBT Access Only" tests.
 *
 * This is a convenience guard, not a security boundary: a user agent can be
 * spoofed. The Live Video Monitoring setting is what actually supervises the test.
 */
export function isPhoneOrTablet(
  userAgent: string = typeof navigator !== "undefined" ? navigator.userAgent : "",
  maxTouchPoints: number = typeof navigator !== "undefined" ? navigator.maxTouchPoints || 0 : 0,
): boolean {
  if (/Android|iPhone|iPad|iPod|Mobile|Tablet|Silk|Kindle|Windows Phone/i.test(userAgent)) {
    return true;
  }
  // iPadOS 13+ sends a desktop Safari user agent.
  return /Macintosh/i.test(userAgent) && maxTouchPoints > 1;
}
