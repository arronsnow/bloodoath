/**
 * Field definitions for the admin collection editor.
 *
 * Every editable collection is described here rather than getting its own
 * screen. Six near-identical CRUD pages would drift apart the moment one of
 * them needed a fix, and the shapes are simple enough that a schema carries
 * them without ceremony.
 */

export type Field =
  | { key: string; label: string; type: "text" | "textarea" | "number" | "color" | "image"; hint?: string }
  | { key: string; label: string; type: "select"; options: { value: string; label: string }[] }
  | { key: string; label: string; type: "tags"; hint?: string }
  | { key: string; label: string; type: "specs"; hint?: string }
  | { key: string; label: string; type: "checkbox" };

export interface CollectionSchema {
  /** URL segment under /admin */
  key: string;
  title: string;
  blurb: string;
  /** Firestore path segments */
  path: string[];
  /** Field shown as the row heading in the list */
  titleField: string;
  fields: Field[];
  blank: Record<string, unknown>;
}

export const COLLECTIONS: CollectionSchema[] = [
  {
    key: "roadmap",
    title: "Roadmap",
    blurb: "The road to 60. The step marked “now” is where the progress bar fills to.",
    path: ["site", "content", "roadmap"],
    titleField: "title",
    fields: [
      { key: "when", label: "When", type: "text", hint: "e.g. Nov 4, Week 2+, At 60" },
      { key: "title", label: "Title", type: "text" },
      { key: "text", label: "Text", type: "textarea" },
      {
        key: "state",
        label: "State",
        type: "select",
        options: [
          { value: "", label: "Upcoming" },
          { value: "now", label: "Now" },
          { value: "done", label: "Done" },
        ],
      },
    ],
    blank: { when: "", title: "New step", text: "", state: "" },
  },
  {
    key: "classes",
    title: "Recruiting board",
    blurb: "Per-class recruiting status and the roles each can fill.",
    path: ["site", "content", "classes"],
    titleField: "name",
    fields: [
      { key: "name", label: "Class", type: "text" },
      { key: "color", label: "Class colour", type: "color" },
      {
        key: "status",
        label: "Status",
        type: "select",
        options: [
          { value: "open", label: "Open" },
          { value: "limited", label: "Limited" },
          { value: "closed", label: "Closed" },
        ],
      },
      {
        key: "specs",
        label: "Specs",
        type: "specs",
        hint: "One per line: Name | Role | status. Role is Tank, Healer, Melee or Ranged; status is open, limited or closed.",
      },
      { key: "icon", label: "Icon path", type: "text" },
    ],
    blank: { name: "New class", color: "#C79C6E", status: "open", specs: [], icon: "" },
  },
  {
    key: "programs",
    title: "Programs",
    blurb: "The bento grid. Layout classes come from the prototype, so changing them will move cards around.",
    path: ["site", "content", "programs"],
    titleField: "title",
    fields: [
      { key: "title", label: "Title", type: "text" },
      { key: "text", label: "Text", type: "textarea" },
      { key: "tags", label: "Tags", type: "tags" },
      { key: "bigStat", label: "Big stat", type: "text", hint: "The oversized number, e.g. 40" },
      { key: "miniStat", label: "Mini stat", type: "text" },
      { key: "className", label: "Layout class", type: "text", hint: "c-raid, c-dng, c-pvp, c-lvl, c-soc" },
      { key: "visual", label: "Visual", type: "text", hint: "“raid” draws the formation diagram" },
      { key: "id", label: "Id", type: "text" },
    ],
    blank: { id: "new", className: "c-pvp", title: "New card", text: "", tags: [] },
  },
  {
    key: "faq",
    title: "FAQ",
    blurb: "Shown in order, as an accordion.",
    path: ["site", "content", "faq"],
    titleField: "q",
    fields: [
      { key: "q", label: "Question", type: "text" },
      { key: "a", label: "Answer", type: "textarea" },
    ],
    blank: { q: "New question", a: "" },
  },
  {
    key: "roles",
    title: "Roles",
    blurb:
      "The ranks the guild uses. Rename them freely; the access each one grants is the tier, " +
      "and only those four values mean anything to the security rules.",
    path: ["ranks"],
    titleField: "name",
    fields: [
      { key: "name", label: "Rank name", type: "text", hint: "Guild Master, Officer, Raider, Trial…" },
      {
        key: "order",
        label: "Order",
        type: "number",
        hint: "Lowest first. This is the hierarchy, top to bottom.",
      },
      {
        key: "tier",
        label: "Access",
        type: "select",
        options: [
          { value: "applicant", label: "Applicant — waiting on a decision" },
          { value: "member", label: "Member — accepted, own profile only" },
          { value: "officer", label: "Officer — reads the roster, edits site content" },
          { value: "admin", label: "Guild Master — everything, including roles" },
        ],
      },
    ],
    blank: { name: "New rank", tier: "member" },
  },
  {
    key: "news",
    title: "News",
    blurb: "Guild posts. Drafts stay hidden from the public site.",
    path: ["news"],
    titleField: "title",
    fields: [
      { key: "title", label: "Title", type: "text" },
      { key: "tag", label: "Tag", type: "text", hint: "Announcement, Beta notes, Guide…" },
      { key: "date", label: "Date", type: "text", hint: "As displayed, e.g. Sep 21, 2026" },
      {
        key: "image",
        label: "Cover picture",
        type: "image",
        hint: "Optional. Without one the generated artwork below is used instead.",
      },
      { key: "hue", label: "Cover hue", type: "number", hint: "0–360; colours the generated artwork" },
      { key: "body", label: "Body", type: "textarea" },
      { key: "draft", label: "Draft", type: "checkbox" },
    ],
    blank: { title: "Untitled post", tag: "Announcement", date: "", image: "", hue: 355, body: "", draft: true },
  },
];

export const schemaFor = (key: string) => COLLECTIONS.find((c) => c.key === key);
