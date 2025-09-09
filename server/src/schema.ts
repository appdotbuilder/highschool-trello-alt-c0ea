import { z } from 'zod';

// User schema
export const userSchema = z.object({
  id: z.number(),
  username: z.string(),
  email: z.string().email(),
  password_hash: z.string(),
  full_name: z.string().nullable(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date()
});

export type User = z.infer<typeof userSchema>;

// Auth schemas
export const registerInputSchema = z.object({
  username: z.string().min(3).max(50),
  email: z.string().email(),
  password: z.string().min(6),
  full_name: z.string().nullable().optional()
});

export type RegisterInput = z.infer<typeof registerInputSchema>;

export const loginInputSchema = z.object({
  email: z.string().email(),
  password: z.string()
});

export type LoginInput = z.infer<typeof loginInputSchema>;

// Board schema
export const boardSchema = z.object({
  id: z.number(),
  name: z.string(),
  description: z.string().nullable(),
  user_id: z.number(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date()
});

export type Board = z.infer<typeof boardSchema>;

export const createBoardInputSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().nullable().optional()
});

export type CreateBoardInput = z.infer<typeof createBoardInputSchema>;

export const updateBoardInputSchema = z.object({
  id: z.number(),
  name: z.string().min(1).max(100).optional(),
  description: z.string().nullable().optional()
});

export type UpdateBoardInput = z.infer<typeof updateBoardInputSchema>;

// Column schema
export const columnSchema = z.object({
  id: z.number(),
  name: z.string(),
  board_id: z.number(),
  position: z.number().int(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date()
});

export type Column = z.infer<typeof columnSchema>;

export const createColumnInputSchema = z.object({
  name: z.string().min(1).max(100),
  board_id: z.number(),
  position: z.number().int().optional()
});

export type CreateColumnInput = z.infer<typeof createColumnInputSchema>;

export const updateColumnInputSchema = z.object({
  id: z.number(),
  name: z.string().min(1).max(100).optional(),
  position: z.number().int().optional()
});

export type UpdateColumnInput = z.infer<typeof updateColumnInputSchema>;

// Priority enum
export const priorityEnum = z.enum(['low', 'medium', 'high', 'urgent']);
export type Priority = z.infer<typeof priorityEnum>;

// Card schema
export const cardSchema = z.object({
  id: z.number(),
  title: z.string(),
  description: z.string().nullable(),
  deadline: z.coerce.date(),
  assignee: z.string().nullable(),
  priority: priorityEnum.nullable(),
  links: z.string().nullable(), // JSON string of links array
  column_id: z.number(),
  position: z.number().int(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date()
});

export type Card = z.infer<typeof cardSchema>;

export const createCardInputSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().nullable().optional(),
  deadline: z.coerce.date(),
  assignee: z.string().nullable().optional(),
  priority: priorityEnum.nullable().optional(),
  links: z.array(z.string().url()).optional(),
  column_id: z.number(),
  position: z.number().int().optional()
});

export type CreateCardInput = z.infer<typeof createCardInputSchema>;

export const updateCardInputSchema = z.object({
  id: z.number(),
  title: z.string().min(1).max(200).optional(),
  description: z.string().nullable().optional(),
  deadline: z.coerce.date().optional(),
  assignee: z.string().nullable().optional(),
  priority: priorityEnum.nullable().optional(),
  links: z.array(z.string().url()).optional(),
  column_id: z.number().optional(),
  position: z.number().int().optional()
});

export type UpdateCardInput = z.infer<typeof updateCardInputSchema>;

// Recurring task schema
export const recurringPatternEnum = z.enum(['daily', 'weekly', 'monthly', 'yearly']);
export type RecurringPattern = z.infer<typeof recurringPatternEnum>;

export const recurringTaskSchema = z.object({
  id: z.number(),
  title: z.string(),
  description: z.string().nullable(),
  pattern: recurringPatternEnum,
  start_date: z.coerce.date(),
  end_date: z.coerce.date().nullable(),
  assignee: z.string().nullable(),
  priority: priorityEnum.nullable(),
  board_id: z.number(),
  column_id: z.number().nullable(),
  user_id: z.number(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date()
});

export type RecurringTask = z.infer<typeof recurringTaskSchema>;

export const createRecurringTaskInputSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().nullable().optional(),
  pattern: recurringPatternEnum,
  start_date: z.coerce.date(),
  end_date: z.coerce.date().nullable().optional(),
  assignee: z.string().nullable().optional(),
  priority: priorityEnum.nullable().optional(),
  board_id: z.number(),
  column_id: z.number().nullable().optional()
});

export type CreateRecurringTaskInput = z.infer<typeof createRecurringTaskInputSchema>;

// Email reminder schema
export const emailReminderSchema = z.object({
  id: z.number(),
  card_id: z.number().nullable(),
  recurring_task_id: z.number().nullable(),
  user_id: z.number(),
  reminder_time: z.coerce.date(),
  sent: z.boolean(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date()
});

export type EmailReminder = z.infer<typeof emailReminderSchema>;

export const createEmailReminderInputSchema = z.object({
  card_id: z.number().nullable().optional(),
  recurring_task_id: z.number().nullable().optional(),
  reminder_time: z.coerce.date()
});

export type CreateEmailReminderInput = z.infer<typeof createEmailReminderInputSchema>;

// Calendar view enum
export const calendarViewEnum = z.enum(['day', 'week', 'month']);
export type CalendarView = z.infer<typeof calendarViewEnum>;

// Calendar query schema
export const calendarQuerySchema = z.object({
  view: calendarViewEnum,
  date: z.coerce.date(),
  board_id: z.number().optional()
});

export type CalendarQuery = z.infer<typeof calendarQuerySchema>;

// Calendar event schema (for returning calendar data)
export const calendarEventSchema = z.object({
  id: z.number(),
  title: z.string(),
  description: z.string().nullable(),
  start_date: z.coerce.date(),
  end_date: z.coerce.date().nullable(),
  type: z.enum(['card', 'recurring_task']),
  priority: priorityEnum.nullable(),
  assignee: z.string().nullable(),
  board_id: z.number(),
  column_id: z.number().nullable()
});

export type CalendarEvent = z.infer<typeof calendarEventSchema>;