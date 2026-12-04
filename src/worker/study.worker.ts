import { createStudy, type StudySetup, type StudySlice } from '../sim';

export interface StudyJob {
  id: number;
  setup: StudySetup;
}

export interface StudyProgress {
  id: number;
  slice: StudySlice;
  finished: boolean;
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<StudyJob>) => void) | null;
  postMessage(message: StudyProgress, transfer?: Transferable[]): void;
};

scope.onmessage = (event) => {
  const { id, setup } = event.data;
  const study = createStudy(setup);
  const done = setup.designs.map(() => 0);
  // The designs take turns in short slices so that all of them fill in together.
  let open = setup.designs.length;
  while (open > 0) {
    open = 0;
    setup.designs.forEach((cultures, design) => {
      if (done[design] >= setup.experiments) return;
      const size = Math.max(5, Math.round(400 / cultures));
      const to = Math.min(setup.experiments, done[design] + size);
      const slice = study.run(design, done[design], to);
      done[design] = to;
      if (to < setup.experiments) open += 1;
      const finished = done.every((n) => n >= setup.experiments);
      scope.postMessage({ id, slice, finished }, [
        slice.p0.buffer,
        slice.mle.buffer,
        slice.fano.buffer,
      ]);
    });
  }
};
