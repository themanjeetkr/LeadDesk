import { describe, expect, it } from "vitest";
import { leadFormSchema, normalizePhone } from "@leaddesk/shared/validation.js";

const validPayload = {
  name: "Asha Rao",
  email: "  Asha@Example.COM ",
  phone: "9876543210",
  company: "Acme Corp",
  budget: "50k-2L",
  message: "We need help setting up our CRM workflow.",
};

describe("shared validation schema", () => {
  it("accepts a valid payload, trims strings, and lowercases email", () => {
    const result = leadFormSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
    expect(result.data.email).toBe("asha@example.com");
    expect(result.data.phone).toBe("9876543210");
  });

  it("normalizes Indian phone numbers with +91 or 0 prefix", () => {
    expect(normalizePhone("+91 98765 43210")).toBe("9876543210");
    expect(normalizePhone("09876543210")).toBe("9876543210");

    expect(leadFormSchema.safeParse({ ...validPayload, phone: "+91-9876543210" }).data.phone).toBe(
      "9876543210"
    );
    expect(leadFormSchema.safeParse({ ...validPayload, phone: "09876543210" }).data.phone).toBe(
      "9876543210"
    );
  });

  it("rejects invalid email addresses", () => {
    const result = leadFormSchema.safeParse({ ...validPayload, email: "not-an-email" });
    expect(result.success).toBe(false);
    expect(result.error.flatten().fieldErrors.email).toBeDefined();
  });

  it("rejects invalid phone numbers (9 digits, 11 digits, letters, bad prefix)", () => {
    for (const phone of ["987654321", "98765432101", "98765abcde", "5876543210"]) {
      const result = leadFormSchema.safeParse({ ...validPayload, phone });
      expect(result.success).toBe(false);
    }
  });

  it("rejects missing required fields and non-string types", () => {
    expect(leadFormSchema.safeParse({}).success).toBe(false);
    expect(leadFormSchema.safeParse({ ...validPayload, name: 12345 }).success).toBe(false);
    expect(leadFormSchema.safeParse({ ...validPayload, phone: 9876543210 }).success).toBe(false);
    expect(leadFormSchema.safeParse({ ...validPayload, message: "Too short" }).success).toBe(false);
  });
});

