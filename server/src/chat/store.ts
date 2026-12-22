import { Pool } from "pg";

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export interface ChatStore {
  addMessage(msg: Omit<ChatMessage, "createdAt">): Promise<ChatMessage>;
  getRecentMessages(matchId: string, limit?: number): Promise<ChatMessage[]>;
}

export class InMemoryChatStore implements ChatStore {
  private readonly messages = new Map<string, ChatMessage[]>();

  async addMessage(msg: Omit<ChatMessage, "createdAt">): Promise<ChatMessage> {
    const stored: ChatMessage = {
      ...msg,
      createdAt: new Date().toISOString(),
    };
    const list = this.messages.get(msg.matchId) ?? [];
    list.push(stored);
    if (list.length > 200) list.shift();
    this.messages.set(msg.matchId, list);
    return { ...stored };
  }

  async getRecentMessages(matchId: string, limit = 50): Promise<ChatMessage[]> {
    const list = this.messages.get(matchId) ?? [];
    return list.slice(-limit).map((m) => ({ ...m }));
  }
}

export class PgChatStore implements ChatStore {
  constructor(private readonly pool: Pool) {}

  async addMessage(msg: Omit<ChatMessage, "createdAt">): Promise<ChatMessage> {
    const result = await this.pool.query(
      `INSERT INTO chat_messages (id, match_id, user_id, user_name, text)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, match_id, user_id, user_name, text, created_at`,
      [msg.id, msg.matchId, msg.userId, msg.userName, msg.text]
    );
    const row = result.rows[0];
    return {
      id: String(row.id),
      matchId: String(row.match_id),
      userId: String(row.user_id),
      userName: String(row.user_name),
      text: String(row.text),
      createdAt: new Date(String(row.created_at)).toISOString(),
    };
  }

  async getRecentMessages(matchId: string, limit = 50): Promise<ChatMessage[]> {
    const result = await this.pool.query(
      `SELECT id, match_id, user_id, user_name, text, created_at
       FROM chat_messages
       WHERE match_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [matchId, limit]
    );
    return result.rows.reverse().map((row) => ({
      id: String(row.id),
      matchId: String(row.match_id),
      userId: String(row.user_id),
      userName: String(row.user_name),
      text: String(row.text),
      createdAt: new Date(String(row.created_at)).toISOString(),
    }));
  }
}
