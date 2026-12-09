import { describe, expect, it } from "vitest";
import {
  buildSeedPlan,
  cleanEmail,
  parseBool,
  parseCondition,
  parseDate,
  parseMoney,
  parseReset,
  resolveColumns,
  splitNames,
} from "@/lib/tracker/seed-parse";

describe("field parsers", () => {
  it("dates: DD/MM/YYYY and friends", () => {
    expect(parseDate("04/11/2026")).toBe("2026-11-04");
    expect(parseDate("4/11/26")).toBe("2026-11-04");
    expect(parseDate("04-11-2026")).toBe("2026-11-04");
    expect(parseDate("2026-11-04")).toBe("2026-11-04");
    expect(parseDate("4 Nov 2026")).toBe("2026-11-04");
    expect(parseDate("Nov 4, 2026")).toBe("2026-11-04");
    expect(parseDate("31/02/2026")).toBeNull();
    expect(parseDate("")).toBeNull();
    expect(parseDate("soon")).toBeNull();
  });

  it("weekly reset text", () => {
    expect(parseReset("Wed 11:30 AM")).toEqual({ weekday: 3, time: "11:30" });
    expect(parseReset("Mon 12:30 AM")).toEqual({ weekday: 1, time: "00:30" });
    expect(parseReset("monday 00:30")).toEqual({ weekday: 1, time: "00:30" });
    expect(parseReset("Fri 12.15pm")).toEqual({ weekday: 5, time: "12:15" });
    expect(parseReset("Sun 9 PM")).toEqual({ weekday: 0, time: "21:00" });
    expect(parseReset("25 apri")).toEqual({ note: "Reset (from sheet): 25 apri" });
    expect(parseReset("")).toBeNull();
  });

  it("emails, money, booleans, names, condition", () => {
    expect(cleanEmail(" TeamSub@gmial.com ")).toBe("teamsub@gmail.com");
    expect(parseMoney("$2,399")).toBe(2399);
    expect(parseMoney("147")).toBe(147);
    expect(parseMoney("")).toBe(0);
    expect(parseBool("Yes")).toBe(true);
    expect(parseBool("No")).toBe(false);
    expect(splitNames("komal, Anusha & Mohan")).toEqual(["Komal", "Anusha", "Mohan"]);
    expect(splitNames("-")).toEqual([]);
    expect(parseCondition("Not working")).toBe("not_working");
    expect(parseCondition("Working")).toBe("working");
  });

  it("resolves sheet headers loosely", () => {
    const { map, missing } = resolveColumns(["Tool Name", "Account Email", "Used By (Names)", "limit reset's on", "pending Invoice"]);
    expect(missing).toEqual([]);
    expect(map.reset).toBe("limit reset's on");
    expect(map.usedBy).toBe("Used By (Names)");
    expect(map.pending).toBe("pending Invoice");
  });
});

const H = [
  "Tool Name",
  "Account Email",
  "Used By (Names)",
  "Cost",
  "Renewal Date",
  "Auto Renew",
  "Card Name",
  "pending Invoice",
  "Notes",
  "Condition",
  "limit reset's on",
  "Status",
  "Days Left",
];
const row = (vals: Partial<Record<(typeof H)[number], string>>) =>
  Object.fromEntries(H.map((h) => [h, vals[h] ?? ""]));

describe("buildSeedPlan (PRD section 8 clean-ups)", () => {
  const rows = [
    row({ "Tool Name": "Cursor", "Account Email": "teamrock@gmail.com", "Used By (Names)": "Komal", Cost: "$20", "Renewal Date": "10/11/2026" }),
    row({ "Tool Name": "Claude", "Account Email": "teamsub@gmial.com", "Used By (Names)": "Mohan", Cost: "100", "Renewal Date": "01/12/2026", "limit reset's on": "Wed 11:30 AM" }),
    row({ "Tool Name": "Claude", "Account Email": "devteam6", "Used By (Names)": "Rudra", Cost: "$2,399" }),
    ...["sales", "claude", "claude2", "claude3", "claude4", "claude5", "claude6"].map((u, i) =>
      row({
        "Tool Name": "Claude",
        "Account Email": `${u}@example.com`,
        "Used By (Names)": i === 1 ? "Deepak, Alex" : "",
        Cost: "147",
        "Renewal Date": "04/11/2026",
        "Card Name": "Deepak SBI Elite",
        "limit reset's on": "Mon 12:30 AM",
        Status: "Active",
      }),
    ),
    row({ "Tool Name": "Claude", "Account Email": "teamrock@gmail.com", "Used By (Names)": "Anusha", "limit reset's on": "25 apri" }),
    row({ "Tool Name": "Claude", "Account Email": "copilotlaunch@gmail.com", Cost: "20" }),
    row({ "Tool Name": "Claude", "Account Email": "teamsub@gmail.com", "Used By (Names)": "Mohan, Harshith" }),
    row({ "Tool Name": "Claude", "Account Email": "devteam6@gmail.com", "Used By (Names)": "Rudra", Condition: "Not working" }),
    row({}),
  ];
  const plan = buildSeedPlan(rows, H);
  const acc = (tool: string, email: string) => plan.accounts.find((a) => a.tool === tool && a.email === email);

  it("seven example.com logins share one $147 subscription", () => {
    const team = plan.subscriptions.filter((s) => s.planName === "Claude Team (7 seats)");
    expect(team).toHaveLength(1);
    expect(team[0]).toMatchObject({ costUsd: 147, renewalDate: "2026-11-04", cardName: "Deepak SBI Elite" });
    expect(plan.accounts.filter((a) => a.subscriptionKey === team[0].key)).toHaveLength(7);
    expect(acc("claude", "claude@example.com")?.members).toEqual(["Deepak", "Alex"]);
    expect(acc("claude", "sales@example.com")).toMatchObject({ resetWeekday: 1, resetTime: "00:30" });
  });

  it("gmial typo fixed and duplicate merged", () => {
    expect(plan.accounts.filter((a) => a.email === "teamsub@gmail.com")).toHaveLength(1);
    expect(acc("claude", "teamsub@gmail.com")?.members).toEqual(["Mohan", "Harshith"]);
    expect(acc("claude", "teamsub@gmail.com")?.sourceRows).toEqual([3, 14]);
  });

  it("domain-less devteam6 merged into devteam6@gmail.com", () => {
    const team6 = plan.accounts.filter((a) => a.email.startsWith("devteam6"));
    expect(team6).toHaveLength(1);
    expect(team6[0].email).toBe("devteam6@gmail.com");
    expect(team6[0].condition).toBe("not_working");
    const sub = plan.subscriptions.find((s) => s.key === team6[0].subscriptionKey);
    expect(sub?.costUsd).toBe(2399); // monthly, as confirmed
  });

  it("teamrock kept as two accounts with different tools; monthly date moved to notes", () => {
    expect(acc("cursor", "teamrock@gmail.com")).toBeDefined();
    expect(acc("claude", "teamrock@gmail.com")?.notes).toBe("Reset (from sheet): 25 apri");
    expect(acc("claude", "teamrock@gmail.com")?.resetWeekday).toBeNull();
  });

  it("missing renewal date → null with a warning", () => {
    const a = acc("claude", "copilotlaunch@gmail.com")!;
    expect(plan.subscriptions.find((s) => s.key === a.subscriptionKey)?.renewalDate).toBeNull();
    expect(plan.warnings.some((w) => w.includes("copilotlaunch@gmail.com has no renewal date"))).toBe(true);
  });

  it("collects member names", () => {
    expect(plan.memberNames).toEqual(["Alex", "Anusha", "Deepak", "Harshith", "Komal", "Mohan", "Rudra"]);
  });

  it("fails clearly when required columns are missing", () => {
    expect(() => buildSeedPlan([], ["Foo", "Bar"])).toThrow(/missing required column/);
  });
});
