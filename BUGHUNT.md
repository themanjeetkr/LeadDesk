# Bug Hunt — Login Handler Review (Part 3)

## Original Code

```js
app.post('/api/login', async (req, res) => {
  const user = await db.users.findOne({ email: req.body.email, password: req.body.password });
  if (user) { res.cookie('auth', user._id); return res.json({ ok: true, user }); }
  res.json({ ok: false, error: 'Wrong password for ' + req.body.email });
});
```

## Bugs & Security Issues Found

1. **Plaintext password comparison:** Queries `password: req.body.password` directly, which implies passwords are stored in plaintext instead of salted hashes (e.g. `bcrypt`).
2. **NoSQL injection risk:** Passing raw `req.body.email` and `req.body.password` into `findOne()` allows an attacker to send objects like `{ "$ne": "" }` to bypass authentication.
3. **Missing input validation:** Does not verify that `email` and `password` exist, are strings, or are trimmed/lowercased before querying.
4. **Unsigned, forgeable auth cookie:** Stores raw `user._id` directly in the `auth` cookie; anyone can guess or swap another user's ID to impersonate them.
5. **Insecure cookie flags:** Cookie is missing `httpOnly: true` (readable by XSS scripts), `secure: true` (sent over HTTP), `sameSite: "strict"` (CSRF exposure), and `maxAge`.
6. **Password hash / sensitive fields leaked:** `res.json({ ok: true, user })` returns the entire database document, including the password field and internal metadata.
7. **Account enumeration:** `'Wrong password for ' + req.body.email` confirms whether an email exists and reflects raw user input back into the error string.
8. **Wrong HTTP status code on failure:** Returns `200 OK` on failed login instead of `401 Unauthorized`.
9. **No rate limiting:** Allows unlimited brute-force password guesses from the same IP or against the same account.
10. **No error handling:** Missing `try/catch` means database errors cause unhandled promise rejections or leak stack traces.

## Fixed Version

```js
import express from "express";
import bcrypt from "bcrypt";
import { z } from "zod";
import { SignJWT } from "jose";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(200),
});

// Pre-computed dummy hash keeps timing similar when the user does not exist.
const DUMMY_HASH = "$2b$12$CwTycUXWue0Thq9StjUM0uJ8lR8K6qO6H3C4f2i5c7r6k9a0b1c2e";

app.post("/api/login", loginRateLimiter, async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(401).json({ ok: false, error: "Invalid credentials" });
    }

    const { email, password } = parsed.data;
    const user = await db.collection("users").findOne(
      { email },
      { projection: { _id: 1, email: 1, passwordHash: 1, role: 1 } }
    );

    const passwordMatches = await bcrypt.compare(
      password,
      user?.passwordHash || DUMMY_HASH
    );

    if (!user || !passwordMatches) {
      return res.status(401).json({ ok: false, error: "Invalid credentials" });
    }

    const secret = new TextEncoder().encode(process.env.SESSION_SECRET);
    const token = await new SignJWT({ sub: user._id.toString(), role: user.role })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("8h")
      .sign(secret);

    res.cookie("auth", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: 8 * 60 * 60 * 1000,
    });

    // Return only safe public fields — never include password or passwordHash.
    return res.status(200).json({
      ok: true,
      user: { id: user._id.toString(), email: user.email, role: user.role },
    });
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).json({ ok: false, error: "Internal server error" });
  }
});
```

### Why this fixes it
- **Rate limiter (`loginRateLimiter`):** Blocks brute-force guessing (e.g. 5 attempts per IP per 15 min in MongoDB or Redis).
- **Zod validation:** Guarantees strings only (prevents NoSQL operator injection) and normalizes email.
- **`bcrypt.compare` + dummy hash:** Verifies salted hashes safely and avoids timing leaks for unknown emails.
- **Signed JWT in `httpOnly` cookie:** Prevents forging user IDs, blocks JS access, and mitigates CSRF with `sameSite: "strict"`.
- **Generic error + `401` + `try/catch` + safe projection:** Prevents enumeration, leaks no secrets, and handles DB failures cleanly.

