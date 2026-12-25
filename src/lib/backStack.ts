type Layer = { current: () => void };

/** 지금 열려 있는 창들. 나중에 열린 것이 뒤(위)에 옴 */
const layers: Layer[] = [];

/** 창이 열렸음을 알림. 돌려받은 함수를 부르면 빠짐 */
export function pushLayer(layer: Layer): () => void {
  layers.push(layer);
  return () => {
    const i = layers.indexOf(layer);
    if (i >= 0) layers.splice(i, 1);
  };
}

/** 가장 위에 열린 창 하나만 닫음. 열린 창이 없으면 false */
export function closeTopLayer(): boolean {
  if (!layers.length) return false;
  layers[layers.length - 1].current();
  return true;
}
