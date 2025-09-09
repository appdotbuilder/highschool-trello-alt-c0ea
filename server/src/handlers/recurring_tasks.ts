import { db } from '../db';
import { recurringTasksTable, boardsTable, columnsTable, cardsTable } from '../db/schema';
import { type CreateRecurringTaskInput, type RecurringTask } from '../schema';
import { eq, and, gte, lte } from 'drizzle-orm';

export const createRecurringTask = async (input: CreateRecurringTaskInput, userId: number): Promise<RecurringTask> => {
  try {
    // Validate that the user owns the board
    const boards = await db.select()
      .from(boardsTable)
      .where(and(
        eq(boardsTable.id, input.board_id),
        eq(boardsTable.user_id, userId)
      ))
      .execute();

    if (boards.length === 0) {
      throw new Error('Board not found or access denied');
    }

    // If column_id is provided, validate it belongs to the board
    if (input.column_id) {
      const columns = await db.select()
        .from(columnsTable)
        .where(and(
          eq(columnsTable.id, input.column_id),
          eq(columnsTable.board_id, input.board_id)
        ))
        .execute();

      if (columns.length === 0) {
        throw new Error('Column not found or does not belong to the specified board');
      }
    }

    // Create the recurring task
    const result = await db.insert(recurringTasksTable)
      .values({
        title: input.title,
        description: input.description || null,
        pattern: input.pattern,
        start_date: input.start_date,
        end_date: input.end_date || null,
        assignee: input.assignee || null,
        priority: input.priority || null,
        board_id: input.board_id,
        column_id: input.column_id || null,
        user_id: userId
      })
      .returning()
      .execute();

    return result[0];
  } catch (error) {
    console.error('Recurring task creation failed:', error);
    throw error;
  }
};

export const getUserRecurringTasks = async (userId: number): Promise<RecurringTask[]> => {
  try {
    const results = await db.select()
      .from(recurringTasksTable)
      .where(eq(recurringTasksTable.user_id, userId))
      .execute();

    return results;
  } catch (error) {
    console.error('Failed to fetch user recurring tasks:', error);
    throw error;
  }
};

export const getRecurringTaskById = async (taskId: number, userId: number): Promise<RecurringTask> => {
  try {
    const results = await db.select()
      .from(recurringTasksTable)
      .where(and(
        eq(recurringTasksTable.id, taskId),
        eq(recurringTasksTable.user_id, userId)
      ))
      .execute();

    if (results.length === 0) {
      throw new Error('Recurring task not found or access denied');
    }

    return results[0];
  } catch (error) {
    console.error('Failed to fetch recurring task:', error);
    throw error;
  }
};

export const updateRecurringTask = async (taskId: number, input: Partial<CreateRecurringTaskInput>, userId: number): Promise<RecurringTask> => {
  try {
    // First verify ownership
    const existing = await getRecurringTaskById(taskId, userId);

    // If board_id is being updated, validate ownership
    if (input.board_id && input.board_id !== existing.board_id) {
      const boards = await db.select()
        .from(boardsTable)
        .where(and(
          eq(boardsTable.id, input.board_id),
          eq(boardsTable.user_id, userId)
        ))
        .execute();

      if (boards.length === 0) {
        throw new Error('Board not found or access denied');
      }
    }

    // If column_id is being updated, validate it belongs to the board
    if (input.column_id !== undefined) {
      const boardId = input.board_id || existing.board_id;
      if (input.column_id) {
        const columns = await db.select()
          .from(columnsTable)
          .where(and(
            eq(columnsTable.id, input.column_id),
            eq(columnsTable.board_id, boardId)
          ))
          .execute();

        if (columns.length === 0) {
          throw new Error('Column not found or does not belong to the specified board');
        }
      }
    }

    // Update the recurring task
    const updateData: any = { updated_at: new Date() };
    
    if (input.title !== undefined) updateData.title = input.title;
    if (input.description !== undefined) updateData.description = input.description;
    if (input.pattern !== undefined) updateData.pattern = input.pattern;
    if (input.start_date !== undefined) updateData.start_date = input.start_date;
    if (input.end_date !== undefined) updateData.end_date = input.end_date;
    if (input.assignee !== undefined) updateData.assignee = input.assignee;
    if (input.priority !== undefined) updateData.priority = input.priority;
    if (input.board_id !== undefined) updateData.board_id = input.board_id;
    if (input.column_id !== undefined) updateData.column_id = input.column_id;

    const result = await db.update(recurringTasksTable)
      .set(updateData)
      .where(eq(recurringTasksTable.id, taskId))
      .returning()
      .execute();

    return result[0];
  } catch (error) {
    console.error('Recurring task update failed:', error);
    throw error;
  }
};

export const deleteRecurringTask = async (taskId: number, userId: number): Promise<{ success: boolean }> => {
  try {
    // First verify ownership
    await getRecurringTaskById(taskId, userId);

    // Delete the recurring task
    await db.delete(recurringTasksTable)
      .where(eq(recurringTasksTable.id, taskId))
      .execute();

    return { success: true };
  } catch (error) {
    console.error('Recurring task deletion failed:', error);
    throw error;
  }
};

export const generateRecurringCards = async (startDate: Date, endDate: Date, userId: number): Promise<{ generated: number }> => {
  try {
    // Get all active recurring tasks for the user
    let query = db.select()
      .from(recurringTasksTable)
      .where(eq(recurringTasksTable.user_id, userId));

    // Filter by date range - tasks that are active within the specified period
    const conditions = [eq(recurringTasksTable.user_id, userId)];
    
    // Task must start before or on the end date
    conditions.push(lte(recurringTasksTable.start_date, endDate));

    // Task must not have ended before the start date (or have no end date)
    // This is a complex condition, so we'll handle it in application logic

    const recurringTasks = await query.execute();

    let generatedCount = 0;

    for (const task of recurringTasks) {
      // Skip if task has ended before our start date
      if (task.end_date && task.end_date < startDate) {
        continue;
      }

      // Skip if task starts after our end date
      if (task.start_date > endDate) {
        continue;
      }

      // Generate cards based on pattern
      const cardDates = generateCardDates(task, startDate, endDate);
      
      for (const cardDate of cardDates) {
        // Check if card already exists for this date
        const existingCards = await db.select()
          .from(cardsTable)
          .where(and(
            eq(cardsTable.title, task.title),
            eq(cardsTable.deadline, cardDate)
          ))
          .execute();

        if (existingCards.length === 0) {
          // Get the highest position in the column (or use 0 if no column specified)
          let position = 0;
          if (task.column_id) {
            const maxPositionResult = await db.select()
              .from(cardsTable)
              .where(eq(cardsTable.column_id, task.column_id))
              .execute();
            
            position = maxPositionResult.length > 0 
              ? Math.max(...maxPositionResult.map(c => c.position)) + 1 
              : 0;
          }

          // Create the card
          await db.insert(cardsTable)
            .values({
              title: task.title,
              description: task.description,
              deadline: cardDate,
              assignee: task.assignee,
              priority: task.priority,
              links: null, // Recurring tasks don't have links
              column_id: task.column_id || 1, // Default to first column if none specified
              position: position
            })
            .execute();

          generatedCount++;
        }
      }
    }

    return { generated: generatedCount };
  } catch (error) {
    console.error('Recurring cards generation failed:', error);
    throw error;
  }
};

// Helper function to generate card dates based on recurring pattern
function generateCardDates(task: RecurringTask, startDate: Date, endDate: Date): Date[] {
  const dates: Date[] = [];
  let currentDate = new Date(Math.max(task.start_date.getTime(), startDate.getTime()));
  
  while (currentDate <= endDate) {
    // Stop if we've passed the task's end date
    if (task.end_date && currentDate > task.end_date) {
      break;
    }

    dates.push(new Date(currentDate));

    // Calculate next occurrence based on pattern
    switch (task.pattern) {
      case 'daily':
        currentDate.setDate(currentDate.getDate() + 1);
        break;
      case 'weekly':
        currentDate.setDate(currentDate.getDate() + 7);
        break;
      case 'monthly':
        currentDate.setMonth(currentDate.getMonth() + 1);
        break;
      case 'yearly':
        currentDate.setFullYear(currentDate.getFullYear() + 1);
        break;
    }
  }

  return dates;
}