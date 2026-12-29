// 문서 허브 화면이 아는 유일한 데이터 경계. RPL-633.
// 모양은 문서 허브 Web API 초안(OpenAPI, 아직 발효 전)을 따른다. 실제 API가 생기면 이 인터페이스의 구현만 바꾼다.
export type DocumentHubErrorCode =
  | 'INVALID_REQUEST'
  | 'INVALID_CURSOR'
  | 'UNAUTHENTICATED'
  | 'DEV_AI_NOT_GRANTED'
  | 'DOCUMENT_HUB_CLOSED'
  | 'CATEGORY_NOT_FOUND'
  | 'DOCUMENT_NOT_FOUND'
  | 'VERSION_CONFLICT'
  | 'CATEGORY_NAME_CONFLICT'
  | 'CATEGORY_NOT_EMPTY'
  | 'CATEGORY_LIMIT_REACHED'
  | 'DOCUMENT_LIMIT_REACHED'
  | 'STORAGE_QUOTA_EXCEEDED'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'DOCUMENT_TOO_LARGE'
  | 'RATE_LIMITED'
  | 'TEMPORARILY_UNAVAILABLE'
  // 쓰기 중단(계약 §12.1). 반영되지 않았다. 읽기는 된다.
  | 'WRITES_PAUSED';

export type HubResult<T> = { ok: true; value: T } | { ok: false; error: DocumentHubErrorCode };

export interface Category {
  id: string;
  name: string;
  documentCount: number;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentSummary {
  id: string;
  title: string;
  categoryId: string;
  sizeBytes: number;
  version: number;
  source: 'web' | 'mcp';
  createdAt: string;
  updatedAt: string;
}

export interface HubDocument {
  document: DocumentSummary;
  content: string;
}

export interface Usage {
  usedPercent: number;
  state: 'empty' | 'normal' | 'near_limit' | 'full';
  documentCount: number;
  categoryCount: number;
}

export interface DocumentDraft {
  title: string;
  // 만들기에서 없으면 서버가 '내 문서'에 넣는다. 수정에서 없으면 카테고리를 그대로 둔다. null·빈 문자열은 보내지 않는다.
  categoryId?: string;
  content: string;
}

// 구현은 예외를 던지지 않는다. 통신 실패도 TEMPORARILY_UNAVAILABLE로 돌려준다.
export interface DocumentHubClient {
  listCategories(): Promise<HubResult<{ items: Category[] }>>;
  createCategory(name: string, idempotencyKey: string): Promise<HubResult<Category>>;
  renameCategory(id: string, name: string, expectedVersion: number): Promise<HubResult<Category>>;
  deleteCategory(id: string, expectedVersion: number): Promise<HubResult<null>>;
  listDocuments(query: {
    categoryId?: string;
    q?: string;
    limit?: number;
    cursor?: string;
  }): Promise<HubResult<{ items: DocumentSummary[]; nextCursor: string | null }>>;
  getDocument(id: string): Promise<HubResult<HubDocument>>;
  createDocument(draft: DocumentDraft, idempotencyKey: string): Promise<HubResult<DocumentSummary>>;
  updateDocument(
    id: string,
    changes: Partial<DocumentDraft> & { expectedVersion: number },
  ): Promise<HubResult<DocumentSummary>>;
  deleteDocument(id: string, expectedVersion: number): Promise<HubResult<null>>;
  getUsage(): Promise<HubResult<Usage>>;
}
