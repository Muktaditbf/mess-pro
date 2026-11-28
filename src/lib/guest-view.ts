// Guest view codes (/view?code=…): 10 characters, no look-alikes (see setGuestView). People may type them in lower case or
// with spaces, so they're cleaned first.
export const cleanViewCode = (input: string) =>
  input.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const isViewCode = (code: string) => /^[A-HJ-NP-Z2-9]{10}$/.test(code);
