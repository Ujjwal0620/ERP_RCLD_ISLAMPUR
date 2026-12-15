import { z } from "zod";

export type VoiceActionType =
  | "navigate"
  | "fill_field"
  | "select_option"
  | "set_checked"
  | "click_element"
  | "search"
  | "scroll"
  | "go_back"
  | "close_modal"
  | "end_session"
  | "confirm_pending"
  | "cancel_pending"
  | "noop";

export const voiceActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("navigate"), path: z.string().min(1).max(300), label: z.string().max(160).optional().default("") }),
  z.object({ type: z.literal("open_entity"), entityType: z.enum(["student_profile","student_fee_ledger","batch","batch_sheet"]), query: z.string().min(1).max(120) }),
  z.object({ type: z.literal("fill_field"), targetId: z.string().max(40).optional().default(""), fieldHint: z.string().max(160).optional().default(""), value: z.string().max(500) }),
  z.object({ type: z.literal("select_option"), targetId: z.string().max(40).optional().default(""), fieldHint: z.string().max(160).optional().default(""), optionQuery: z.string().max(200) }),
  z.object({ type: z.literal("set_radio"), targetId: z.string().max(40).optional().default(""), fieldHint: z.string().max(160).optional().default(""), optionQuery: z.string().max(200) }),
  z.object({ type: z.literal("set_checked"), targetId: z.string().max(40).optional().default(""), fieldHint: z.string().max(160).optional().default(""), checked: z.boolean() }),
  z.object({ type: z.literal("clear_field"), targetId: z.string().max(40).optional().default(""), fieldHint: z.string().max(160).optional().default("") }),
  z.object({ type: z.literal("click_element"), targetId: z.string().max(40).optional().default(""), elementHint: z.string().max(160).optional().default("") }),
  z.object({ type: z.literal("search"), targetId: z.string().max(40).optional().default(""), query: z.string().max(200) }),
  z.object({ type: z.literal("scroll"), direction: z.enum(["up", "down", "top", "bottom"]) }),
  z.object({ type: z.literal("go_back") }),
  z.object({ type: z.literal("close_modal") }),
  z.object({ type: z.literal("end_session") }),
  z.object({ type: z.literal("confirm_pending") }),
  z.object({ type: z.literal("cancel_pending") }),
  z.object({ type: z.literal("noop") }),
]);

export type VoiceAction = z.infer<typeof voiceActionSchema>;

export const pageFieldSchema = z.object({
  voiceId: z.string().max(40),
  tag: z.string().max(30),
  type: z.string().max(40).optional().default(""),
  label: z.string().max(220),
  name: z.string().max(160).optional().default(""),
  placeholder: z.string().max(160).optional().default(""),
  currentValue: z.string().max(260).optional().default(""),
  required: z.boolean().optional().default(false),
  disabled: z.boolean().optional().default(false),
  options: z.array(z.object({ value: z.string().max(260), text: z.string().max(260) })).max(80).optional().default([]),
  role: z.string().max(40).optional().default(""),
});

export type PageFieldSnapshot = z.infer<typeof pageFieldSchema>;

export const pageActionSchema = z.object({
  voiceId: z.string().max(40),
  tag: z.string().max(30),
  text: z.string().max(220),
  kind: z.string().max(40).optional().default(""),
  isDestructiveOrSubmit: z.boolean().optional().default(false),
  disabled: z.boolean().optional().default(false),
});

export type PageActionSnapshot = z.infer<typeof pageActionSchema>;

export const navLinkSchema = z.object({
  text: z.string().max(120),
  path: z.string().max(300),
});

export const pageContextSchema = z.object({
  pathname: z.string().max(300),
  title: z.string().max(220).optional().default(""),
  heading: z.string().max(220).optional().default(""),
  activeModal: z.string().max(220).optional().default(""),
  fields: z.array(pageFieldSchema).max(120).optional().default([]),
  actions: z.array(pageActionSchema).max(80).optional().default([]),
  navLinks: z.array(navLinkSchema).max(60).optional().default([]),
});

export type PageContextSnapshot = z.infer<typeof pageContextSchema>;

export const pendingConfirmationSchema = z.object({
  summary: z.string().max(400),
  actionsToRun: z.array(voiceActionSchema).max(10),
});

export type PendingConfirmation = z.infer<typeof pendingConfirmationSchema>;

export const interpretRequestSchema = z.object({
  transcript: z.string().trim().min(1).max(1000),
  pathname: z.string().trim().max(300).default("/dashboard"),
  pageContext: pageContextSchema.optional(),
  pendingConfirmation: pendingConfirmationSchema.nullable().optional(),
  history: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    text: z.string().max(500),
  })).max(6).optional().default([]),
});

export type InterpretRequest = z.infer<typeof interpretRequestSchema>;

export const interpretResponseSchema = z.object({
  spokenReply: z.string().max(500),
  actions: z.array(voiceActionSchema).max(12).default([]),
  requiresConfirmation: pendingConfirmationSchema.nullable().optional(),
});

export type InterpretResponse = z.infer<typeof interpretResponseSchema>;
