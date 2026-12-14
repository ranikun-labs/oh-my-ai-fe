import {
  APPLY_RECEIVED_MESSAGE,
  APPLY_RETRY_MESSAGE,
  applyResultMessage,
  classifyApplyResponse,
  resolveApplyResultView,
  type ApplySubmitOutcome,
} from '@/pages/beta/applyResult';

const FAILURES: ApplySubmitOutcome[] = [
  'network_error',
  'no_response',
  'forbidden',
  'server_error',
  'other_error',
];

describe('apply result state', () => {
  it('never shows the received message while the public API flag is off', () => {
    expect(resolveApplyResultView(false, 'accepted')).toBe('unavailable');
    expect(resolveApplyResultView(false, null)).toBe('unavailable');
  });

  it('treats a missing submit result as unavailable, not as success', () => {
    expect(resolveApplyResultView(true, null)).toBe('unavailable');
  });

  it('shows the received message only for an accepted response', () => {
    expect(resolveApplyResultView(true, 'accepted')).toBe('received');
    expect(applyResultMessage('received')).toBe(APPLY_RECEIVED_MESSAGE);
  });

  it.each(FAILURES)('shows only the retry message for %s', (outcome) => {
    const view = resolveApplyResultView(true, outcome);
    expect(view).toBe('retry');
    const message = applyResultMessage(view);
    expect(message).toBe(APPLY_RETRY_MESSAGE);
    expect(message).not.toContain(APPLY_RECEIVED_MESSAGE);
    expect(message).not.toMatch(/가입|중복|이미/);
  });

  it('classifies network failure, missing response, status codes', () => {
    expect(classifyApplyResponse(null, true)).toBe('network_error');
    expect(classifyApplyResponse(null, false)).toBe('no_response');
    expect(classifyApplyResponse({ status: 200 }, false)).toBe('accepted');
    expect(classifyApplyResponse({ status: 201 }, false)).toBe('accepted');
    expect(classifyApplyResponse({ status: 403 }, false)).toBe('forbidden');
    expect(classifyApplyResponse({ status: 503 }, false)).toBe('server_error');
    expect(classifyApplyResponse({ status: 409 }, false)).toBe('other_error');
  });

  it('maps a duplicate-looking 409 to the same retry view as any other failure', () => {
    const outcome = classifyApplyResponse({ status: 409 }, false);
    expect(resolveApplyResultView(true, outcome)).toBe('retry');
  });
});
