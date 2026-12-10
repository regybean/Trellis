import { reportAndExit, resolveRoot } from '@acme/workspace-graph';

import { repoIo } from '../io';
import { checkPortable, PORTABLE_HELP } from '../portable';

const { violations, scanned } = checkPortable(
  repoIo(resolveRoot(process.argv.slice(2))),
);

reportAndExit({
  name: 'check-portable',
  violations,
  help: PORTABLE_HELP,
  summary: `check-portable: ${scanned} files carry no reference that only resolves here.`,
});
