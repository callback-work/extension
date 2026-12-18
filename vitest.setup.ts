import { beforeEach } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

// Every test starts with empty extension storage and no listeners left from the one before.
beforeEach(() => {
  fakeBrowser.reset();
});
