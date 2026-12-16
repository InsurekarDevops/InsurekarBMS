import { describe, expect, it } from "vitest";
import {
  changedClientFields,
  CreateClientSchema,
  UpdateClientDeltaSchema,
  type ClientDeltaChanges,
} from "./client-edit";

describe("client information updates", () => {
  it("updates only changed information, leaving other client data untouched", () => {
    expect(changedClientFields({ company_name: "Client", phone: "03001234567", city: "Karachi" }, { company_name: "Client", phone: "03007654321", city: "Karachi" })).toEqual({ phone: "03007654321" });
  });
  it("does not write anything when the information is unchanged", () => {
    expect(changedClientFields({ phone: "03001234567" }, { phone: "03001234567" })).toEqual({});
  });
});

describe("client delta contract", () => {
  it("defaults a new client to corporate", () => {
    expect(CreateClientSchema.parse({ companyName: "Acme" }).clientType).toBe("corporate");
  });

  it("never injects a client type into an edit that did not change it", () => {
    // Regression: the delta schema used to be `CreateClientSchema.partial()`,
    // and Zod keeps `.default()` through `.partial()`, so every save sent
    // `clientType: "corporate"` — editing an individual client silently
    // converted it to a corporate profile.
    const parsed = UpdateClientDeltaSchema.parse({
      id: "7f7c1f5e-1f1f-4b4b-9b9b-1f1f1f1f1f1f",
      changes: { phone: "03007654321" },
    });
    expect(parsed.changes).toEqual({ phone: "03007654321" });
    expect("clientType" in parsed.changes).toBe(false);
  });

  it("still accepts an explicit type change", () => {
    const changes: ClientDeltaChanges = { clientType: "individual" };
    const parsed = UpdateClientDeltaSchema.parse({
      id: "7f7c1f5e-1f1f-4b4b-9b9b-1f1f1f1f1f1f",
      changes,
    });
    expect(parsed.changes.clientType).toBe("individual");
  });

  it("keeps an empty delta empty so the action can skip the write", () => {
    const parsed = UpdateClientDeltaSchema.parse({
      id: "7f7c1f5e-1f1f-4b4b-9b9b-1f1f1f1f1f1f",
      changes: {},
    });
    expect(Object.keys(parsed.changes)).toHaveLength(0);
  });
});
