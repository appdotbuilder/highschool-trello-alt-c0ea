import { db } from '../db';
import { cardsTable, columnsTable, boardsTable } from '../db/schema';
import { type CreateCardInput, type UpdateCardInput, type Card } from '../schema';
import { eq, and, desc, asc, gte, lte, sql, SQL } from 'drizzle-orm';

export const createCard = async (input: CreateCardInput, userId: number): Promise<Card> => {
  try {
    // First verify the user owns the board that contains this column
    const columnWithBoard = await db.select({
      column_id: columnsTable.id,
      board_user_id: boardsTable.user_id
    })
    .from(columnsTable)
    .innerJoin(boardsTable, eq(columnsTable.board_id, boardsTable.id))
    .where(eq(columnsTable.id, input.column_id))
    .execute();

    if (columnWithBoard.length === 0) {
      throw new Error('Column not found');
    }

    if (columnWithBoard[0].board_user_id !== userId) {
      throw new Error('Access denied: You do not own this board');
    }

    // Get the next position if not provided
    let position = input.position;
    if (position === undefined) {
      const maxPositionResult = await db.select({
        maxPosition: sql<number>`COALESCE(MAX(${cardsTable.position}), -1)`
      })
      .from(cardsTable)
      .where(eq(cardsTable.column_id, input.column_id))
      .execute();

      position = (maxPositionResult[0].maxPosition ?? -1) + 1;
    }

    // Create the card
    const result = await db.insert(cardsTable)
      .values({
        title: input.title,
        description: input.description || null,
        deadline: input.deadline,
        assignee: input.assignee || null,
        priority: input.priority || null,
        links: input.links ? JSON.stringify(input.links) : null,
        column_id: input.column_id,
        position: position
      })
      .returning()
      .execute();

    return result[0];
  } catch (error) {
    console.error('Card creation failed:', error);
    throw error;
  }
};

export const getColumnCards = async (columnId: number, userId: number): Promise<Card[]> => {
  try {
    // Verify user owns the board that contains this column
    const columnWithBoard = await db.select({
      column_id: columnsTable.id,
      board_user_id: boardsTable.user_id
    })
    .from(columnsTable)
    .innerJoin(boardsTable, eq(columnsTable.board_id, boardsTable.id))
    .where(eq(columnsTable.id, columnId))
    .execute();

    if (columnWithBoard.length === 0) {
      throw new Error('Column not found');
    }

    if (columnWithBoard[0].board_user_id !== userId) {
      throw new Error('Access denied: You do not own this board');
    }

    // Get cards ordered by position
    const cards = await db.select()
      .from(cardsTable)
      .where(eq(cardsTable.column_id, columnId))
      .orderBy(asc(cardsTable.position))
      .execute();

    return cards;
  } catch (error) {
    console.error('Get column cards failed:', error);
    throw error;
  }
};

export const getCardById = async (cardId: number, userId: number): Promise<Card> => {
  try {
    // Get card with board ownership validation
    const cardWithBoard = await db.select({
      id: cardsTable.id,
      title: cardsTable.title,
      description: cardsTable.description,
      deadline: cardsTable.deadline,
      assignee: cardsTable.assignee,
      priority: cardsTable.priority,
      links: cardsTable.links,
      column_id: cardsTable.column_id,
      position: cardsTable.position,
      created_at: cardsTable.created_at,
      updated_at: cardsTable.updated_at,
      board_user_id: boardsTable.user_id
    })
    .from(cardsTable)
    .innerJoin(columnsTable, eq(cardsTable.column_id, columnsTable.id))
    .innerJoin(boardsTable, eq(columnsTable.board_id, boardsTable.id))
    .where(eq(cardsTable.id, cardId))
    .execute();

    if (cardWithBoard.length === 0) {
      throw new Error('Card not found');
    }

    if (cardWithBoard[0].board_user_id !== userId) {
      throw new Error('Access denied: You do not own this board');
    }

    const cardData = cardWithBoard[0];
    return {
      id: cardData.id,
      title: cardData.title,
      description: cardData.description,
      deadline: cardData.deadline,
      assignee: cardData.assignee,
      priority: cardData.priority,
      links: cardData.links,
      column_id: cardData.column_id,
      position: cardData.position,
      created_at: cardData.created_at,
      updated_at: cardData.updated_at
    };
  } catch (error) {
    console.error('Get card by ID failed:', error);
    throw error;
  }
};

export const updateCard = async (input: UpdateCardInput, userId: number): Promise<Card> => {
  try {
    // Verify user owns the board that contains this card
    const cardWithBoard = await db.select({
      card_id: cardsTable.id,
      board_user_id: boardsTable.user_id
    })
    .from(cardsTable)
    .innerJoin(columnsTable, eq(cardsTable.column_id, columnsTable.id))
    .innerJoin(boardsTable, eq(columnsTable.board_id, boardsTable.id))
    .where(eq(cardsTable.id, input.id))
    .execute();

    if (cardWithBoard.length === 0) {
      throw new Error('Card not found');
    }

    if (cardWithBoard[0].board_user_id !== userId) {
      throw new Error('Access denied: You do not own this board');
    }

    // If moving to a different column, verify ownership of target column
    if (input.column_id !== undefined) {
      const targetColumnWithBoard = await db.select({
        column_id: columnsTable.id,
        board_user_id: boardsTable.user_id
      })
      .from(columnsTable)
      .innerJoin(boardsTable, eq(columnsTable.board_id, boardsTable.id))
      .where(eq(columnsTable.id, input.column_id))
      .execute();

      if (targetColumnWithBoard.length === 0) {
        throw new Error('Target column not found');
      }

      if (targetColumnWithBoard[0].board_user_id !== userId) {
        throw new Error('Access denied: You do not own the target board');
      }
    }

    // Build update object
    const updateData: any = {};
    if (input.title !== undefined) updateData.title = input.title;
    if (input.description !== undefined) updateData.description = input.description;
    if (input.deadline !== undefined) updateData.deadline = input.deadline;
    if (input.assignee !== undefined) updateData.assignee = input.assignee;
    if (input.priority !== undefined) updateData.priority = input.priority;
    if (input.links !== undefined) updateData.links = JSON.stringify(input.links);
    if (input.column_id !== undefined) updateData.column_id = input.column_id;
    if (input.position !== undefined) updateData.position = input.position;

    // Update the card
    const result = await db.update(cardsTable)
      .set(updateData)
      .where(eq(cardsTable.id, input.id))
      .returning()
      .execute();

    return result[0];
  } catch (error) {
    console.error('Card update failed:', error);
    throw error;
  }
};

export const deleteCard = async (cardId: number, userId: number): Promise<{ success: boolean }> => {
  try {
    // Verify user owns the board that contains this card
    const cardWithBoard = await db.select({
      card_id: cardsTable.id,
      board_user_id: boardsTable.user_id
    })
    .from(cardsTable)
    .innerJoin(columnsTable, eq(cardsTable.column_id, columnsTable.id))
    .innerJoin(boardsTable, eq(columnsTable.board_id, boardsTable.id))
    .where(eq(cardsTable.id, cardId))
    .execute();

    if (cardWithBoard.length === 0) {
      throw new Error('Card not found');
    }

    if (cardWithBoard[0].board_user_id !== userId) {
      throw new Error('Access denied: You do not own this board');
    }

    // Delete the card
    await db.delete(cardsTable)
      .where(eq(cardsTable.id, cardId))
      .execute();

    return { success: true };
  } catch (error) {
    console.error('Card deletion failed:', error);
    throw error;
  }
};

export const moveCard = async (cardId: number, targetColumnId: number, position: number, userId: number): Promise<Card> => {
  try {
    // Verify user owns both the card and target column
    const cardWithBoard = await db.select({
      card_id: cardsTable.id,
      board_user_id: boardsTable.user_id
    })
    .from(cardsTable)
    .innerJoin(columnsTable, eq(cardsTable.column_id, columnsTable.id))
    .innerJoin(boardsTable, eq(columnsTable.board_id, boardsTable.id))
    .where(eq(cardsTable.id, cardId))
    .execute();

    if (cardWithBoard.length === 0) {
      throw new Error('Card not found');
    }

    if (cardWithBoard[0].board_user_id !== userId) {
      throw new Error('Access denied: You do not own this board');
    }

    // Verify target column ownership
    const targetColumnWithBoard = await db.select({
      column_id: columnsTable.id,
      board_user_id: boardsTable.user_id
    })
    .from(columnsTable)
    .innerJoin(boardsTable, eq(columnsTable.board_id, boardsTable.id))
    .where(eq(columnsTable.id, targetColumnId))
    .execute();

    if (targetColumnWithBoard.length === 0) {
      throw new Error('Target column not found');
    }

    if (targetColumnWithBoard[0].board_user_id !== userId) {
      throw new Error('Access denied: You do not own the target board');
    }

    // Move the card
    const result = await db.update(cardsTable)
      .set({
        column_id: targetColumnId,
        position: position
      })
      .where(eq(cardsTable.id, cardId))
      .returning()
      .execute();

    return result[0];
  } catch (error) {
    console.error('Card move failed:', error);
    throw error;
  }
};

export const getCardsByDeadline = async (startDate: Date, endDate: Date, userId: number): Promise<Card[]> => {
  try {
    // Get all cards from user's boards within the date range
    const cards = await db.select({
      id: cardsTable.id,
      title: cardsTable.title,
      description: cardsTable.description,
      deadline: cardsTable.deadline,
      assignee: cardsTable.assignee,
      priority: cardsTable.priority,
      links: cardsTable.links,
      column_id: cardsTable.column_id,
      position: cardsTable.position,
      created_at: cardsTable.created_at,
      updated_at: cardsTable.updated_at
    })
    .from(cardsTable)
    .innerJoin(columnsTable, eq(cardsTable.column_id, columnsTable.id))
    .innerJoin(boardsTable, eq(columnsTable.board_id, boardsTable.id))
    .where(and(
      eq(boardsTable.user_id, userId),
      gte(cardsTable.deadline, startDate),
      lte(cardsTable.deadline, endDate)
    ))
    .orderBy(asc(cardsTable.deadline))
    .execute();

    return cards;
  } catch (error) {
    console.error('Get cards by deadline failed:', error);
    throw error;
  }
};