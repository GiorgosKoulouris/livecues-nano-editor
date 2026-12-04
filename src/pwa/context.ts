import { createContext } from 'react';
import { NO_UPDATES, type Updates } from './updates';

export const UpdatesContext = createContext<Updates>(NO_UPDATES);
