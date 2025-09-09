import { db } from '../db';
import { boardsTable, usersTable } from '../db/schema';
import { type CreateBoardInput, type UpdateBoardInput, type Board } from '../schema';
import { eq, and } from 'drizzle-orm';

export const createBoard = async (input: CreateBoardInput, userId: number): Promise<Board> => {
  try {
    // Verify user exists first to prevent foreign key constraint violation
    const user = await db.select()
      .from(usersTable)
      .where(eq(usersTable.id, userId))
      .execute();

    if (user.length === 0) {
      throw new Error(`User with id ${userId} not found`);
    }

    // Insert board record
    const result = await db.insert(boardsTable)
      .values({
        name: input.name,
        description: input.description || null,
        user_id: userId
      })
      .returning()
      .execute();

    return result[0];
  } catch (error) {
    console.error('Board creation failed:', error);
    throw error;
  }
};

export const getUserBoards = async (userId: number): Promise<Board[]> => {
  try {
    const results = await db.select()
      .from(boardsTable)
      .where(eq(boardsTable.user_id, userId))
      .execute();

    return results;
  } catch (error) {
    console.error('Fetching user boards failed:', error);
    throw error;
  }
};

export const getBoardById = async (boardId: number, userId: number): Promise<Board> => {
  try {
    const results = await db.select()
      .from(boardsTable)
      .where(and(
        eq(boardsTable.id, boardId),
        eq(boardsTable.user_id, userId)
      ))
      .execute();

    if (results.length === 0) {
      throw new Error(`Board with id ${boardId} not found or not owned by user ${userId}`);
    }

    return results[0];
  } catch (error) {
    console.error('Fetching board by id failed:', error);
    throw error;
  }
};

export const updateBoard = async (input: UpdateBoardInput, userId: number): Promise<Board> => {
  try {
    // First verify the board exists and belongs to the user
    await getBoardById(input.id, userId);

    // Build the update values only for provided fields
    const updateValues: { name?: string; description?: string | null } = {};
    
    if (input.name !== undefined) {
      updateValues.name = input.name;
    }
    
    if (input.description !== undefined) {
      updateValues.description = input.description;
    }

    // Only proceed with update if there are fields to update
    if (Object.keys(updateValues).length === 0) {
      // No fields to update, just return the existing board
      return await getBoardById(input.id, userId);
    }

    const results = await db.update(boardsTable)
      .set(updateValues)
      .where(and(
        eq(boardsTable.id, input.id),
        eq(boardsTable.user_id, userId)
      ))
      .returning()
      .execute();

    return results[0];
  } catch (error) {
    console.error('Board update failed:', error);
    throw error;
  }
};

export const deleteBoard = async (boardId: number, userId: number): Promise<{ success: boolean }> => {
  try {
    // First verify the board exists and belongs to the user
    await getBoardById(boardId, userId);

    const result = await db.delete(boardsTable)
      .where(and(
        eq(boardsTable.id, boardId),
        eq(boardsTable.user_id, userId)
      ))
      .execute();

    return { success: true };
  } catch (error) {
    console.error('Board deletion failed:', error);
    throw error;
  }
};