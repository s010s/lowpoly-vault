/** Only called at first gallery mount, not while browsing or restoring popstate. */
export function initialWheelPosition({index,count,height,slot,saved}) {
  const visibleHeight=Math.max(0,Number.isFinite(height)?height:0);
  const pad=Math.max(0,(visibleHeight-slot)/2);
  const max=Math.max(0,count*slot+pad*2-visibleHeight);
  const clamp=value=>Math.max(0,Math.min(max,value));
  const valid=index>=0&&index<count;
  const centered=valid?clamp(index*slot):0;
  const position=Number.isFinite(saved)?clamp(saved):centered;
  // An elected item excluded by search/facets must not reset the filtered list.
  if(!valid)return position;
  // If the mobile collection is not measurable yet, remember the elected row
  // for the first visible list rather than retaining an unknowable old viewport.
  if(!visibleHeight)return centered;
  const top=pad+index*slot;
  return top+slot>position&&top<position+visibleHeight?position:centered;
}
