import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, boardsTable, columnsTable, cardsTable } from '../db/schema';
import { type CreateCardInput, type UpdateCardInput } from '../schema';
import {
  createCard,
  getColumnCards,
  getCardById,
  updateCard,
  deleteCard,
  moveCard,
  getCardsByDeadline
} from '../handlers/cards';
import { eq } from 'drizzle-orm';

describe('Card handlers', () => {
  let testUserId: number;
  let otherUserId: number;
  let testBoardId: number;
  let otherBoardId: number;
  let testColumnId: number;
  let otherColumnId: number;

  beforeEach(async () => {
    await createDB();
    
    // Create test users
    const users = await db.insert(usersTable)
      .values([
        {
          username: 'testuser',
          email: 'test@example.com',
          password_hash: 'hashedpassword',
          full_name: 'Test User'
        },
        {
          username: 'otheruser',
          email: 'other@example.com',
          password_hash: 'hashedpassword',
          full_name: 'Other User'
        }
      ])
      .returning()
      .execute();

    testUserId = users[0].id;
    otherUserId = users[1].id;

    // Create test boards
    const boards = await db.insert(boardsTable)
      .values([
        {
          name: 'Test Board',
          description: 'Test board for cards',
          user_id: testUserId
        },
        {
          name: 'Other Board',
          description: 'Board owned by other user',
          user_id: otherUserId
        }
      ])
      .returning()
      .execute();

    testBoardId = boards[0].id;
    otherBoardId = boards[1].id;

    // Create test columns
    const columns = await db.insert(columnsTable)
      .values([
        {
          name: 'To Do',
          board_id: testBoardId,
          position: 0
        },
        {
          name: 'Other Column',
          board_id: otherBoardId,
          position: 0
        }
      ])
      .returning()
      .execute();

    testColumnId = columns[0].id;
    otherColumnId = columns[1].id;
  });

  afterEach(resetDB);

  describe('createCard', () => {
    const testInput: CreateCardInput = {
      title: 'Test Card',
      description: 'A test card',
      deadline: new Date('2024-12-31'),
      assignee: 'John Doe',
      priority: 'high',
      links: ['https://example.com'],
      column_id: 0, // Will be set in tests
      position: 0
    };

    it('should create a card successfully', async () => {
      const input = { ...testInput, column_id: testColumnId };
      
      const result = await createCard(input, testUserId);

      expect(result.title).toEqual('Test Card');
      expect(result.description).toEqual('A test card');
      expect(result.deadline).toEqual(new Date('2024-12-31'));
      expect(result.assignee).toEqual('John Doe');
      expect(result.priority).toEqual('high');
      expect(result.links).toEqual('["https://example.com"]');
      expect(result.column_id).toEqual(testColumnId);
      expect(result.position).toEqual(0);
      expect(result.id).toBeDefined();
      expect(result.created_at).toBeInstanceOf(Date);
    });

    it('should create card with auto-assigned position', async () => {
      // Create first card
      const firstCard = await createCard({
        ...testInput,
        column_id: testColumnId,
        position: 0
      }, testUserId);

      // Create second card without position (remove position from input)
      const { position, ...inputWithoutPosition } = testInput;
      const secondCard = await createCard({
        ...inputWithoutPosition,
        column_id: testColumnId,
        title: 'Second Card'
      }, testUserId);

      expect(firstCard.position).toEqual(0);
      expect(secondCard.position).toEqual(1);
    });

    it('should create card with minimal required fields', async () => {
      const minimalInput: CreateCardInput = {
        title: 'Minimal Card',
        deadline: new Date('2024-12-31'),
        column_id: testColumnId
      };

      const result = await createCard(minimalInput, testUserId);

      expect(result.title).toEqual('Minimal Card');
      expect(result.description).toBeNull();
      expect(result.assignee).toBeNull();
      expect(result.priority).toBeNull();
      expect(result.links).toBeNull();
    });

    it('should reject creating card in non-existent column', async () => {
      const input = { ...testInput, column_id: 99999 };

      await expect(createCard(input, testUserId)).rejects.toThrow(/Column not found/i);
    });

    it('should reject creating card in column user does not own', async () => {
      const input = { ...testInput, column_id: otherColumnId };

      await expect(createCard(input, testUserId)).rejects.toThrow(/Access denied/i);
    });
  });

  describe('getColumnCards', () => {
    beforeEach(async () => {
      // Create test cards in different positions
      await db.insert(cardsTable)
        .values([
          {
            title: 'Card 1',
            deadline: new Date('2024-12-31'),
            column_id: testColumnId,
            position: 1
          },
          {
            title: 'Card 2',
            deadline: new Date('2024-12-31'),
            column_id: testColumnId,
            position: 0
          },
          {
            title: 'Card 3',
            deadline: new Date('2024-12-31'),
            column_id: testColumnId,
            position: 2
          }
        ])
        .execute();
    });

    it('should get all cards in a column ordered by position', async () => {
      const cards = await getColumnCards(testColumnId, testUserId);

      expect(cards).toHaveLength(3);
      expect(cards[0].title).toEqual('Card 2'); // position 0
      expect(cards[1].title).toEqual('Card 1'); // position 1
      expect(cards[2].title).toEqual('Card 3'); // position 2
    });

    it('should reject access to column user does not own', async () => {
      await expect(getColumnCards(otherColumnId, testUserId)).rejects.toThrow(/Access denied/i);
    });

    it('should reject access to non-existent column', async () => {
      await expect(getColumnCards(99999, testUserId)).rejects.toThrow(/Column not found/i);
    });
  });

  describe('getCardById', () => {
    let testCardId: number;

    beforeEach(async () => {
      const cards = await db.insert(cardsTable)
        .values({
          title: 'Test Card',
          description: 'Card description',
          deadline: new Date('2024-12-31'),
          assignee: 'John Doe',
          priority: 'high',
          links: '["https://example.com"]',
          column_id: testColumnId,
          position: 0
        })
        .returning()
        .execute();

      testCardId = cards[0].id;
    });

    it('should get card by ID successfully', async () => {
      const card = await getCardById(testCardId, testUserId);

      expect(card.title).toEqual('Test Card');
      expect(card.description).toEqual('Card description');
      expect(card.assignee).toEqual('John Doe');
      expect(card.priority).toEqual('high');
      expect(card.links).toEqual('["https://example.com"]');
      expect(card.id).toEqual(testCardId);
    });

    it('should reject access to card user does not own', async () => {
      await expect(getCardById(testCardId, otherUserId)).rejects.toThrow(/Access denied/i);
    });

    it('should reject access to non-existent card', async () => {
      await expect(getCardById(99999, testUserId)).rejects.toThrow(/Card not found/i);
    });
  });

  describe('updateCard', () => {
    let testCardId: number;
    let anotherColumnId: number;

    beforeEach(async () => {
      // Create another column in the same board
      const columns = await db.insert(columnsTable)
        .values({
          name: 'In Progress',
          board_id: testBoardId,
          position: 1
        })
        .returning()
        .execute();

      anotherColumnId = columns[0].id;

      // Create test card
      const cards = await db.insert(cardsTable)
        .values({
          title: 'Test Card',
          description: 'Original description',
          deadline: new Date('2024-12-31'),
          assignee: 'John Doe',
          priority: 'medium',
          links: '["https://example.com"]',
          column_id: testColumnId,
          position: 0
        })
        .returning()
        .execute();

      testCardId = cards[0].id;
    });

    it('should update card fields successfully', async () => {
      const updateInput: UpdateCardInput = {
        id: testCardId,
        title: 'Updated Card',
        description: 'Updated description',
        assignee: 'Jane Doe',
        priority: 'high',
        links: ['https://updated.com', 'https://example2.com']
      };

      const result = await updateCard(updateInput, testUserId);

      expect(result.title).toEqual('Updated Card');
      expect(result.description).toEqual('Updated description');
      expect(result.assignee).toEqual('Jane Doe');
      expect(result.priority).toEqual('high');
      expect(result.links).toEqual('["https://updated.com","https://example2.com"]');
    });

    it('should move card to different column', async () => {
      const updateInput: UpdateCardInput = {
        id: testCardId,
        column_id: anotherColumnId,
        position: 5
      };

      const result = await updateCard(updateInput, testUserId);

      expect(result.column_id).toEqual(anotherColumnId);
      expect(result.position).toEqual(5);
    });

    it('should reject updating card user does not own', async () => {
      const updateInput: UpdateCardInput = {
        id: testCardId,
        title: 'Hacked Card'
      };

      await expect(updateCard(updateInput, otherUserId)).rejects.toThrow(/Access denied/i);
    });

    it('should reject moving card to column user does not own', async () => {
      const updateInput: UpdateCardInput = {
        id: testCardId,
        column_id: otherColumnId
      };

      await expect(updateCard(updateInput, testUserId)).rejects.toThrow(/Access denied/i);
    });

    it('should reject updating non-existent card', async () => {
      const updateInput: UpdateCardInput = {
        id: 99999,
        title: 'Non-existent Card'
      };

      await expect(updateCard(updateInput, testUserId)).rejects.toThrow(/Card not found/i);
    });
  });

  describe('deleteCard', () => {
    let testCardId: number;

    beforeEach(async () => {
      const cards = await db.insert(cardsTable)
        .values({
          title: 'Card to Delete',
          deadline: new Date('2024-12-31'),
          column_id: testColumnId,
          position: 0
        })
        .returning()
        .execute();

      testCardId = cards[0].id;
    });

    it('should delete card successfully', async () => {
      const result = await deleteCard(testCardId, testUserId);

      expect(result.success).toBe(true);

      // Verify card is deleted
      const cards = await db.select()
        .from(cardsTable)
        .where(eq(cardsTable.id, testCardId))
        .execute();

      expect(cards).toHaveLength(0);
    });

    it('should reject deleting card user does not own', async () => {
      await expect(deleteCard(testCardId, otherUserId)).rejects.toThrow(/Access denied/i);
    });

    it('should reject deleting non-existent card', async () => {
      await expect(deleteCard(99999, testUserId)).rejects.toThrow(/Card not found/i);
    });
  });

  describe('moveCard', () => {
    let testCardId: number;
    let anotherColumnId: number;

    beforeEach(async () => {
      // Create another column in the same board
      const columns = await db.insert(columnsTable)
        .values({
          name: 'Done',
          board_id: testBoardId,
          position: 1
        })
        .returning()
        .execute();

      anotherColumnId = columns[0].id;

      // Create test card
      const cards = await db.insert(cardsTable)
        .values({
          title: 'Card to Move',
          deadline: new Date('2024-12-31'),
          column_id: testColumnId,
          position: 0
        })
        .returning()
        .execute();

      testCardId = cards[0].id;
    });

    it('should move card successfully', async () => {
      const result = await moveCard(testCardId, anotherColumnId, 3, testUserId);

      expect(result.column_id).toEqual(anotherColumnId);
      expect(result.position).toEqual(3);
      expect(result.title).toEqual('Card to Move');
    });

    it('should reject moving card user does not own', async () => {
      await expect(moveCard(testCardId, anotherColumnId, 0, otherUserId)).rejects.toThrow(/Access denied/i);
    });

    it('should reject moving card to column user does not own', async () => {
      await expect(moveCard(testCardId, otherColumnId, 0, testUserId)).rejects.toThrow(/Access denied/i);
    });

    it('should reject moving non-existent card', async () => {
      await expect(moveCard(99999, anotherColumnId, 0, testUserId)).rejects.toThrow(/Card not found/i);
    });

    it('should reject moving to non-existent column', async () => {
      await expect(moveCard(testCardId, 99999, 0, testUserId)).rejects.toThrow(/Target column not found/i);
    });
  });

  describe('getCardsByDeadline', () => {
    beforeEach(async () => {
      // Create cards with different deadlines
      await db.insert(cardsTable)
        .values([
          {
            title: 'Card 1',
            deadline: new Date('2024-01-15'),
            column_id: testColumnId,
            position: 0
          },
          {
            title: 'Card 2',
            deadline: new Date('2024-01-20'),
            column_id: testColumnId,
            position: 1
          },
          {
            title: 'Card 3',
            deadline: new Date('2024-02-01'),
            column_id: testColumnId,
            position: 2
          }
        ])
        .execute();

      // Create card in other user's board (should not be returned)
      await db.insert(cardsTable)
        .values({
          title: 'Other User Card',
          deadline: new Date('2024-01-18'),
          column_id: otherColumnId,
          position: 0
        })
        .execute();
    });

    it('should get cards within date range ordered by deadline', async () => {
      const startDate = new Date('2024-01-10');
      const endDate = new Date('2024-01-25');

      const cards = await getCardsByDeadline(startDate, endDate, testUserId);

      expect(cards).toHaveLength(2);
      expect(cards[0].title).toEqual('Card 1'); // 2024-01-15
      expect(cards[1].title).toEqual('Card 2'); // 2024-01-20
      expect(cards[0].deadline.getTime()).toBeLessThan(cards[1].deadline.getTime());
    });

    it('should return empty array when no cards in date range', async () => {
      const startDate = new Date('2024-03-01');
      const endDate = new Date('2024-03-31');

      const cards = await getCardsByDeadline(startDate, endDate, testUserId);

      expect(cards).toHaveLength(0);
    });

    it('should only return cards from user-owned boards', async () => {
      const startDate = new Date('2024-01-01');
      const endDate = new Date('2024-12-31');

      const cards = await getCardsByDeadline(startDate, endDate, testUserId);

      expect(cards).toHaveLength(3);
      cards.forEach(card => {
        expect(card.title).not.toEqual('Other User Card');
      });
    });

    it('should handle exact date boundaries', async () => {
      const startDate = new Date('2024-01-15'); // Exact match with Card 1
      const endDate = new Date('2024-01-20');   // Exact match with Card 2

      const cards = await getCardsByDeadline(startDate, endDate, testUserId);

      expect(cards).toHaveLength(2);
      expect(cards[0].title).toEqual('Card 1');
      expect(cards[1].title).toEqual('Card 2');
    });
  });
});