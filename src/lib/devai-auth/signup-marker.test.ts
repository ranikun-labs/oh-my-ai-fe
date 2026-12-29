import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  clearSignupMarker,
  isSignupMarker,
  readSignupMarker,
  saveSignupMarker,
} from '@/lib/devai-auth/signup-marker';

const MARKER = 'synthetic-marker-0123456789';

describe('가입 표식 저장', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it('탭의 sessionStorage에 저장하고 읽고 지운다', () => {
    expect(saveSignupMarker(MARKER)).toBe(true);
    expect(readSignupMarker()).toBe(MARKER);
    clearSignupMarker();
    expect(readSignupMarker()).toBeNull();
  });

  it('형식이 다른 값은 표식으로 읽지 않는다', () => {
    window.sessionStorage.setItem('omai.devai.signupMarker', 'short');
    expect(readSignupMarker()).toBeNull();
    expect(isSignupMarker('has space in it here 123')).toBe(false);
    expect(isSignupMarker(undefined)).toBe(false);
  });

  it('저장소를 쓸 수 없으면 저장을 실패로 알리고 읽기도 비어 있다', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(saveSignupMarker(MARKER)).toBe(false);
    expect(readSignupMarker()).toBeNull();
  });
});
