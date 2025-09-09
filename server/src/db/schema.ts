import { serial, text, pgTable, timestamp, integer, boolean, pgEnum } from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// Enums
export const priorityEnum = pgEnum('priority', ['low', 'medium', 'high', 'urgent']);
export const recurringPatternEnum = pgEnum('recurring_pattern', ['daily', 'weekly', 'monthly', 'yearly']);

// Users table
export const usersTable = pgTable('users', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(),
  email: text('email').notNull().unique(),
  password_hash: text('password_hash').notNull(),
  full_name: text('full_name'), // Nullable
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull()
});

// Boards table
export const boardsTable = pgTable('boards', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description'), // Nullable
  user_id: integer('user_id').notNull().references(() => usersTable.id, { onDelete: 'cascade' }),
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull()
});

// Columns table
export const columnsTable = pgTable('columns', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  board_id: integer('board_id').notNull().references(() => boardsTable.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull()
});

// Cards table
export const cardsTable = pgTable('cards', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description'), // Nullable
  deadline: timestamp('deadline').notNull(),
  assignee: text('assignee'), // Nullable
  priority: priorityEnum('priority'), // Nullable
  links: text('links'), // Nullable JSON string
  column_id: integer('column_id').notNull().references(() => columnsTable.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull()
});

// Recurring tasks table
export const recurringTasksTable = pgTable('recurring_tasks', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description'), // Nullable
  pattern: recurringPatternEnum('pattern').notNull(),
  start_date: timestamp('start_date').notNull(),
  end_date: timestamp('end_date'), // Nullable
  assignee: text('assignee'), // Nullable
  priority: priorityEnum('priority'), // Nullable
  board_id: integer('board_id').notNull().references(() => boardsTable.id, { onDelete: 'cascade' }),
  column_id: integer('column_id').references(() => columnsTable.id, { onDelete: 'set null' }), // Nullable
  user_id: integer('user_id').notNull().references(() => usersTable.id, { onDelete: 'cascade' }),
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull()
});

// Email reminders table
export const emailRemindersTable = pgTable('email_reminders', {
  id: serial('id').primaryKey(),
  card_id: integer('card_id').references(() => cardsTable.id, { onDelete: 'cascade' }), // Nullable
  recurring_task_id: integer('recurring_task_id').references(() => recurringTasksTable.id, { onDelete: 'cascade' }), // Nullable
  user_id: integer('user_id').notNull().references(() => usersTable.id, { onDelete: 'cascade' }),
  reminder_time: timestamp('reminder_time').notNull(),
  sent: boolean('sent').default(false).notNull(),
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull()
});

// Relations
export const usersRelations = relations(usersTable, ({ many }) => ({
  boards: many(boardsTable),
  recurringTasks: many(recurringTasksTable),
  emailReminders: many(emailRemindersTable)
}));

export const boardsRelations = relations(boardsTable, ({ one, many }) => ({
  user: one(usersTable, {
    fields: [boardsTable.user_id],
    references: [usersTable.id]
  }),
  columns: many(columnsTable),
  recurringTasks: many(recurringTasksTable)
}));

export const columnsRelations = relations(columnsTable, ({ one, many }) => ({
  board: one(boardsTable, {
    fields: [columnsTable.board_id],
    references: [boardsTable.id]
  }),
  cards: many(cardsTable),
  recurringTasks: many(recurringTasksTable)
}));

export const cardsRelations = relations(cardsTable, ({ one, many }) => ({
  column: one(columnsTable, {
    fields: [cardsTable.column_id],
    references: [columnsTable.id]
  }),
  emailReminders: many(emailRemindersTable)
}));

export const recurringTasksRelations = relations(recurringTasksTable, ({ one, many }) => ({
  user: one(usersTable, {
    fields: [recurringTasksTable.user_id],
    references: [usersTable.id]
  }),
  board: one(boardsTable, {
    fields: [recurringTasksTable.board_id],
    references: [boardsTable.id]
  }),
  column: one(columnsTable, {
    fields: [recurringTasksTable.column_id],
    references: [columnsTable.id]
  }),
  emailReminders: many(emailRemindersTable)
}));

export const emailRemindersRelations = relations(emailRemindersTable, ({ one }) => ({
  user: one(usersTable, {
    fields: [emailRemindersTable.user_id],
    references: [usersTable.id]
  }),
  card: one(cardsTable, {
    fields: [emailRemindersTable.card_id],
    references: [cardsTable.id]
  }),
  recurringTask: one(recurringTasksTable, {
    fields: [emailRemindersTable.recurring_task_id],
    references: [recurringTasksTable.id]
  })
}));

// TypeScript types for the table schemas
export type User = typeof usersTable.$inferSelect;
export type NewUser = typeof usersTable.$inferInsert;

export type Board = typeof boardsTable.$inferSelect;
export type NewBoard = typeof boardsTable.$inferInsert;

export type Column = typeof columnsTable.$inferSelect;
export type NewColumn = typeof columnsTable.$inferInsert;

export type Card = typeof cardsTable.$inferSelect;
export type NewCard = typeof cardsTable.$inferInsert;

export type RecurringTask = typeof recurringTasksTable.$inferSelect;
export type NewRecurringTask = typeof recurringTasksTable.$inferInsert;

export type EmailReminder = typeof emailRemindersTable.$inferSelect;
export type NewEmailReminder = typeof emailRemindersTable.$inferInsert;

// Export all tables for proper query building
export const tables = {
  users: usersTable,
  boards: boardsTable,
  columns: columnsTable,
  cards: cardsTable,
  recurringTasks: recurringTasksTable,
  emailReminders: emailRemindersTable
};