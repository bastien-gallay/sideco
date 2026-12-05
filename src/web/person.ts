/** A person who came through the public host, as the page names them: their e-mail before its @ (T472). */
export const personOf = (email: string): string => email.split("@")[0] || email;
