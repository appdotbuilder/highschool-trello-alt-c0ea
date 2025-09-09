import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, boardsTable, columnsTable, cardsTable, recurringTasksTable, emailRemindersTable } from '../db/schema';
import { type CreateEmailReminderInput } from '../schema';
import {
  createEmailReminder,
  getUserEmailReminders,
  getPendingEmailReminders,
  markReminderAsSent,
  deleteEmailReminder,
  sendEmailReminder,
  processEmailReminderQueue
} from '../handlers/email_reminders';
import { eq, and } from 'drizzle-orm';

describe('email reminders handlers', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  let userId: number;
  let otherUserId: number;
  let boardId: number;
  let columnId: number;
  let cardId: number;
  let recurringTaskId: number;

  beforeEach(async () => {
    // Create test users
    const users = await db.insert(usersTable)
      .values([
        {
          username: 'testuser',
          email: 'test@example.com',
          password_hash: 'hashed_password',
          full_name: 'Test User'
        },
        {
          username: 'otheruser',
          email: 'other@example.com',
          password_hash: 'hashed_password',
          full_name: 'Other User'
        }
      ])
      .returning()
      .execute();

    userId = users[0].id;
    otherUserId = users[1].id;

    // Create test board
    const boards = await db.insert(boardsTable)
      .values({
        name: 'Test Board',
        description: 'A board for testing',
        user_id: userId
      })
      .returning()
      .execute();

    boardId = boards[0].id;

    // Create test column
    const columns = await db.insert(columnsTable)
      .values({
        name: 'Test Column',
        board_id: boardId,
        position: 1
      })
      .returning()
      .execute();

    columnId = columns[0].id;

    // Create test card
    const cards = await db.insert(cardsTable)
      .values({
        title: 'Test Card',
        description: 'A card for testing',
        deadline: new Date('2024-12-31'),
        assignee: 'test@example.com',
        priority: 'medium',
        column_id: columnId,
        position: 1
      })
      .returning()
      .execute();

    cardId = cards[0].id;

    // Create test recurring task
    const recurringTasks = await db.insert(recurringTasksTable)
      .values({
        title: 'Test Recurring Task',
        description: 'A recurring task for testing',
        pattern: 'weekly',
        start_date: new Date('2024-01-01'),
        assignee: 'test@example.com',
        priority: 'high',
        board_id: boardId,
        column_id: columnId,
        user_id: userId
      })
      .returning()
      .execute();

    recurringTaskId = recurringTasks[0].id;
  });

  describe('createEmailReminder', () => {
    it('should create email reminder for a card', async () => {
      const reminderTime = new Date('2024-12-30T10:00:00Z');
      const input: CreateEmailReminderInput = {
        card_id: cardId,
        reminder_time: reminderTime
      };

      const result = await createEmailReminder(input, userId);

      expect(result.card_id).toEqual(cardId);
      expect(result.recurring_task_id).toBeNull();
      expect(result.user_id).toEqual(userId);
      expect(result.reminder_time).toEqual(reminderTime);
      expect(result.sent).toBe(false);
      expect(result.id).toBeDefined();
      expect(result.created_at).toBeInstanceOf(Date);
      expect(result.updated_at).toBeInstanceOf(Date);
    });

    it('should create email reminder for a recurring task', async () => {
      const reminderTime = new Date('2024-12-30T10:00:00Z');
      const input: CreateEmailReminderInput = {
        recurring_task_id: recurringTaskId,
        reminder_time: reminderTime
      };

      const result = await createEmailReminder(input, userId);

      expect(result.card_id).toBeNull();
      expect(result.recurring_task_id).toEqual(recurringTaskId);
      expect(result.user_id).toEqual(userId);
      expect(result.reminder_time).toEqual(reminderTime);
      expect(result.sent).toBe(false);
    });

    it('should save reminder to database', async () => {
      const reminderTime = new Date('2024-12-30T10:00:00Z');
      const input: CreateEmailReminderInput = {
        card_id: cardId,
        reminder_time: reminderTime
      };

      const result = await createEmailReminder(input, userId);

      const reminders = await db.select()
        .from(emailRemindersTable)
        .where(eq(emailRemindersTable.id, result.id))
        .execute();

      expect(reminders).toHaveLength(1);
      expect(reminders[0].card_id).toEqual(cardId);
      expect(reminders[0].user_id).toEqual(userId);
      expect(reminders[0].sent).toBe(false);
    });

    it('should throw error when neither card_id nor recurring_task_id provided', async () => {
      const input: CreateEmailReminderInput = {
        reminder_time: new Date('2024-12-30T10:00:00Z')
      };

      await expect(createEmailReminder(input, userId)).rejects.toThrow(/Either card_id or recurring_task_id must be provided/i);
    });

    it('should throw error when card does not exist', async () => {
      const input: CreateEmailReminderInput = {
        card_id: 99999,
        reminder_time: new Date('2024-12-30T10:00:00Z')
      };

      await expect(createEmailReminder(input, userId)).rejects.toThrow(/Card not found or user does not have access/i);
    });

    it('should throw error when user does not own the card', async () => {
      const input: CreateEmailReminderInput = {
        card_id: cardId,
        reminder_time: new Date('2024-12-30T10:00:00Z')
      };

      await expect(createEmailReminder(input, otherUserId)).rejects.toThrow(/Card not found or user does not have access/i);
    });

    it('should throw error when recurring task does not exist', async () => {
      const input: CreateEmailReminderInput = {
        recurring_task_id: 99999,
        reminder_time: new Date('2024-12-30T10:00:00Z')
      };

      await expect(createEmailReminder(input, userId)).rejects.toThrow(/Recurring task not found or user does not have access/i);
    });

    it('should throw error when user does not own the recurring task', async () => {
      const input: CreateEmailReminderInput = {
        recurring_task_id: recurringTaskId,
        reminder_time: new Date('2024-12-30T10:00:00Z')
      };

      await expect(createEmailReminder(input, otherUserId)).rejects.toThrow(/Recurring task not found or user does not have access/i);
    });
  });

  describe('getUserEmailReminders', () => {
    it('should return empty array when user has no reminders', async () => {
      const result = await getUserEmailReminders(userId);
      expect(result).toHaveLength(0);
    });

    it('should return user email reminders', async () => {
      // Create test reminders
      await db.insert(emailRemindersTable)
        .values([
          {
            card_id: cardId,
            user_id: userId,
            reminder_time: new Date('2024-12-30T10:00:00Z'),
            sent: false
          },
          {
            recurring_task_id: recurringTaskId,
            user_id: userId,
            reminder_time: new Date('2024-12-31T15:00:00Z'),
            sent: true
          },
          {
            card_id: cardId,
            user_id: otherUserId,
            reminder_time: new Date('2024-12-29T09:00:00Z'),
            sent: false
          }
        ])
        .execute();

      const result = await getUserEmailReminders(userId);

      expect(result).toHaveLength(2);
      expect(result.every(r => r.user_id === userId)).toBe(true);
    });
  });

  describe('getPendingEmailReminders', () => {
    it('should return empty array when no pending reminders', async () => {
      const result = await getPendingEmailReminders();
      expect(result).toHaveLength(0);
    });

    it('should return only pending reminders due now or in the past', async () => {
      const now = new Date();
      const past = new Date(now.getTime() - 60000); // 1 minute ago
      const future = new Date(now.getTime() + 60000); // 1 minute from now

      await db.insert(emailRemindersTable)
        .values([
          {
            card_id: cardId,
            user_id: userId,
            reminder_time: past,
            sent: false
          },
          {
            recurring_task_id: recurringTaskId,
            user_id: userId,
            reminder_time: now,
            sent: false
          },
          {
            card_id: cardId,
            user_id: userId,
            reminder_time: future,
            sent: false
          },
          {
            recurring_task_id: recurringTaskId,
            user_id: userId,
            reminder_time: past,
            sent: true
          }
        ])
        .execute();

      const result = await getPendingEmailReminders();

      expect(result).toHaveLength(2);
      expect(result.every(r => r.sent === false)).toBe(true);
      expect(result.every(r => r.reminder_time <= now)).toBe(true);
    });
  });

  describe('markReminderAsSent', () => {
    it('should mark reminder as sent', async () => {
      const reminders = await db.insert(emailRemindersTable)
        .values({
          card_id: cardId,
          user_id: userId,
          reminder_time: new Date('2024-12-30T10:00:00Z'),
          sent: false
        })
        .returning()
        .execute();

      const reminderId = reminders[0].id;
      const result = await markReminderAsSent(reminderId);

      expect(result.id).toEqual(reminderId);
      expect(result.sent).toBe(true);
      expect(result.updated_at).toBeInstanceOf(Date);

      // Verify in database
      const updatedReminder = await db.select()
        .from(emailRemindersTable)
        .where(eq(emailRemindersTable.id, reminderId))
        .execute();

      expect(updatedReminder[0].sent).toBe(true);
    });

    it('should throw error when reminder does not exist', async () => {
      await expect(markReminderAsSent(99999)).rejects.toThrow(/Email reminder not found/i);
    });
  });

  describe('deleteEmailReminder', () => {
    it('should delete user email reminder', async () => {
      const reminders = await db.insert(emailRemindersTable)
        .values({
          card_id: cardId,
          user_id: userId,
          reminder_time: new Date('2024-12-30T10:00:00Z'),
          sent: false
        })
        .returning()
        .execute();

      const reminderId = reminders[0].id;
      const result = await deleteEmailReminder(reminderId, userId);

      expect(result.success).toBe(true);

      // Verify deletion
      const deletedReminder = await db.select()
        .from(emailRemindersTable)
        .where(eq(emailRemindersTable.id, reminderId))
        .execute();

      expect(deletedReminder).toHaveLength(0);
    });

    it('should throw error when reminder does not exist', async () => {
      await expect(deleteEmailReminder(99999, userId)).rejects.toThrow(/Email reminder not found or user does not have access/i);
    });

    it('should throw error when user does not own reminder', async () => {
      const reminders = await db.insert(emailRemindersTable)
        .values({
          card_id: cardId,
          user_id: userId,
          reminder_time: new Date('2024-12-30T10:00:00Z'),
          sent: false
        })
        .returning()
        .execute();

      const reminderId = reminders[0].id;

      await expect(deleteEmailReminder(reminderId, otherUserId)).rejects.toThrow(/Email reminder not found or user does not have access/i);
    });
  });

  describe('sendEmailReminder', () => {
    it('should successfully send email reminder', async () => {
      const reminder = {
        id: 1,
        card_id: cardId,
        recurring_task_id: null,
        user_id: userId,
        reminder_time: new Date('2024-12-30T10:00:00Z'),
        sent: false,
        created_at: new Date(),
        updated_at: new Date()
      };

      const result = await sendEmailReminder(reminder);

      expect(result.success).toBe(true);
    });
  });

  describe('processEmailReminderQueue', () => {
    it('should process empty queue', async () => {
      const result = await processEmailReminderQueue();

      expect(result.processed).toEqual(0);
      expect(result.sent).toEqual(0);
      expect(result.failed).toEqual(0);
    });

    it('should process pending reminders successfully', async () => {
      const past = new Date(Date.now() - 60000); // 1 minute ago

      await db.insert(emailRemindersTable)
        .values([
          {
            card_id: cardId,
            user_id: userId,
            reminder_time: past,
            sent: false
          },
          {
            recurring_task_id: recurringTaskId,
            user_id: userId,
            reminder_time: past,
            sent: false
          }
        ])
        .execute();

      const result = await processEmailReminderQueue();

      expect(result.processed).toEqual(2);
      expect(result.sent).toEqual(2);
      expect(result.failed).toEqual(0);

      // Verify reminders were marked as sent
      const sentReminders = await db.select()
        .from(emailRemindersTable)
        .where(and(
          eq(emailRemindersTable.user_id, userId),
          eq(emailRemindersTable.sent, true)
        ))
        .execute();

      expect(sentReminders).toHaveLength(2);
    });
  });
});