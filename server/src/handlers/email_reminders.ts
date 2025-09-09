import { db } from '../db';
import { emailRemindersTable, cardsTable, recurringTasksTable, usersTable, columnsTable, boardsTable } from '../db/schema';
import { type CreateEmailReminderInput, type EmailReminder } from '../schema';
import { eq, and, lte, or } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';

export const createEmailReminder = async (input: CreateEmailReminderInput, userId: number): Promise<EmailReminder> => {
  try {
    // Validate that at least one of card_id or recurring_task_id is provided
    if (!input.card_id && !input.recurring_task_id) {
      throw new Error('Either card_id or recurring_task_id must be provided');
    }

    // Validate ownership of the card or recurring task
    if (input.card_id) {
      const cardOwnership = await db.select()
        .from(cardsTable)
        .innerJoin(columnsTable, eq(cardsTable.column_id, columnsTable.id))
        .innerJoin(boardsTable, eq(columnsTable.board_id, boardsTable.id))
        .where(and(
          eq(cardsTable.id, input.card_id),
          eq(boardsTable.user_id, userId)
        ))
        .execute();

      if (cardOwnership.length === 0) {
        throw new Error('Card not found or user does not have access');
      }
    }

    if (input.recurring_task_id) {
      const taskOwnership = await db.select()
        .from(recurringTasksTable)
        .where(and(
          eq(recurringTasksTable.id, input.recurring_task_id),
          eq(recurringTasksTable.user_id, userId)
        ))
        .execute();

      if (taskOwnership.length === 0) {
        throw new Error('Recurring task not found or user does not have access');
      }
    }

    // Create the email reminder
    const result = await db.insert(emailRemindersTable)
      .values({
        card_id: input.card_id || null,
        recurring_task_id: input.recurring_task_id || null,
        user_id: userId,
        reminder_time: input.reminder_time,
        sent: false
      })
      .returning()
      .execute();

    return result[0];
  } catch (error) {
    console.error('Email reminder creation failed:', error);
    throw error;
  }
};

export const getUserEmailReminders = async (userId: number): Promise<EmailReminder[]> => {
  try {
    const result = await db.select()
      .from(emailRemindersTable)
      .where(eq(emailRemindersTable.user_id, userId))
      .execute();

    return result;
  } catch (error) {
    console.error('Failed to fetch user email reminders:', error);
    throw error;
  }
};

export const getPendingEmailReminders = async (): Promise<EmailReminder[]> => {
  try {
    const now = new Date();
    const result = await db.select()
      .from(emailRemindersTable)
      .where(and(
        eq(emailRemindersTable.sent, false),
        lte(emailRemindersTable.reminder_time, now)
      ))
      .execute();

    return result;
  } catch (error) {
    console.error('Failed to fetch pending email reminders:', error);
    throw error;
  }
};

export const markReminderAsSent = async (reminderId: number): Promise<EmailReminder> => {
  try {
    const result = await db.update(emailRemindersTable)
      .set({
        sent: true,
        updated_at: new Date()
      })
      .where(eq(emailRemindersTable.id, reminderId))
      .returning()
      .execute();

    if (result.length === 0) {
      throw new Error('Email reminder not found');
    }

    return result[0];
  } catch (error) {
    console.error('Failed to mark reminder as sent:', error);
    throw error;
  }
};

export const deleteEmailReminder = async (reminderId: number, userId: number): Promise<{ success: boolean }> => {
  try {
    const result = await db.delete(emailRemindersTable)
      .where(and(
        eq(emailRemindersTable.id, reminderId),
        eq(emailRemindersTable.user_id, userId)
      ))
      .returning()
      .execute();

    if (result.length === 0) {
      throw new Error('Email reminder not found or user does not have access');
    }

    return { success: true };
  } catch (error) {
    console.error('Failed to delete email reminder:', error);
    throw error;
  }
};

export const sendEmailReminder = async (reminder: EmailReminder): Promise<{ success: boolean }> => {
  try {
    // In a real application, this would integrate with an SMTP service
    // For now, we'll simulate sending the email
    console.log(`Sending email reminder ${reminder.id} to user ${reminder.user_id} at ${reminder.reminder_time}`);
    
    // Simulate email sending delay
    await new Promise(resolve => setTimeout(resolve, 100));
    
    return { success: true };
  } catch (error) {
    console.error('Failed to send email reminder:', error);
    throw error;
  }
};

export const processEmailReminderQueue = async (): Promise<{ processed: number; sent: number; failed: number }> => {
  try {
    const pendingReminders = await getPendingEmailReminders();
    let sent = 0;
    let failed = 0;

    for (const reminder of pendingReminders) {
      try {
        await sendEmailReminder(reminder);
        await markReminderAsSent(reminder.id);
        sent++;
      } catch (error) {
        console.error(`Failed to process reminder ${reminder.id}:`, error);
        failed++;
      }
    }

    return {
      processed: pendingReminders.length,
      sent,
      failed
    };
  } catch (error) {
    console.error('Failed to process email reminder queue:', error);
    throw error;
  }
};