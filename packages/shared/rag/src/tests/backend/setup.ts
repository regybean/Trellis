import { vi } from 'vitest';

import { fakeModelsModule } from '../../testing';

vi.mock('@acme/models', () => fakeModelsModule());
