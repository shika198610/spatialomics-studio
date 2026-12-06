type Partition = { positions: readonly string[]; labels: readonly number[]; count: number };

export function alignClusters(reference: Partition, candidate: Partition) {
  const referenceLabels = new Map(reference.positions.map((id, row) => [id, reference.labels[row]]));
  const overlap = Array.from({length: candidate.count}, () => Array<number>(reference.count).fill(0));
  candidate.positions.forEach((id, row) => {
    const referenceId = referenceLabels.get(id);
    if (referenceId !== undefined) overlap[candidate.labels[row]][referenceId]++;
  });

  // Hungarian minimization on the padded square costs. Dummy and zero-overlap
  // assignments participate in optimization but never become display matches.
  const size = Math.max(reference.count, candidate.count);
  const cost = (row: number, column: number) => -(overlap[row - 1]?.[column - 1] ?? 0);
  const u = Array<number>(size + 1).fill(0), v = [...u];
  const assigned = [...u], previous = [...u];
  for (let row = 1; row <= size; row++) {
    assigned[0] = row;
    const dist = Array<number>(size + 1).fill(Infinity);
    const visited = Array<boolean>(size + 1).fill(false);
    let column = 0;
    do {
      visited[column] = true;
      const nextRow = assigned[column];
      let delta = Infinity, nextColumn = 0;
      for (let other = 1; other <= size; other++) {
        if (visited[other]) continue;
        const residual = cost(nextRow, other) - u[nextRow] - v[other];
        if (residual < dist[other]) {
          dist[other] = residual;
          previous[other] = column;
        }
        if (dist[other] < delta) { delta = dist[other]; nextColumn = other; }
      }
      for (let other = 0; other <= size; other++) {
        if (visited[other]) { u[assigned[other]] += delta; v[other] -= delta; }
        else dist[other] -= delta;
      }
      column = nextColumn;
    } while (assigned[column] !== 0);
    do {
      const prior = previous[column];
      assigned[column] = assigned[prior];
      column = prior;
    } while (column !== 0);
  }

  const matches = Array<number | null>(candidate.count).fill(null);
  for (let column = 1; column <= reference.count; column++) {
    const row = assigned[column] - 1, ref = column - 1;
    if (overlap[row]?.[ref] > 0) matches[row] = ref;
  }
  return {overlap, matches};
}
