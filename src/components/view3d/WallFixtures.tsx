import { useMemo } from 'react';
import { PLATE, pickFixtures } from '../../lib/fixtures';
import type { Furniture, Opening, Room, WallFrame } from '../../types/layout';
import { M, wallTransform } from './coords';
import { chromeMat, gapMat, paintMat } from './materials';
import { Merged } from './Merged';
import { DecorLayer, RBox, WallSide } from './parts';

/** 조명 스위치(2구): 얇은 판 + 살짝 눌린 두 버튼. 원점 = 판 가운데, +z = 방 안쪽 */
function SwitchPlate() {
  const [w, h] = [M(PLATE.switch.w), M(PLATE.switch.h)];
  return (
    <>
      <RBox args={[w, h, 0.008]} radius={0.0028} position={[0, 0, 0.004]} material={paintMat('#f6f5f1', 0.38)} castShadow={false} />
      <mesh position={[0, 0, 0.0082]} material={gapMat()}>
        <planeGeometry args={[0.0565, 0.0745]} />
      </mesh>
      {[-1, 1].map((s) => (
        <RBox key={s} args={[0.0272, 0.073, 0.006]} radius={0.002} position={[s * 0.0141, 0, 0.0088]} rotation={[s * 0.035, 0, 0]} material={paintMat('#fbfaf7', 0.32)} castShadow={false} />
      ))}
    </>
  );
}

/** 콘센트(2구): 둥근 소켓 두 개 + 꽂는 구멍 + 접지 단자 */
function OutletPlate() {
  const [w, h] = [M(PLATE.outlet.w), M(PLATE.outlet.h)];
  return (
    <>
      <RBox args={[w, h, 0.008]} radius={0.0028} position={[0, 0, 0.004]} material={paintMat('#f6f5f1', 0.38)} castShadow={false} />
      {[-1, 1].map((s) => (
        <group key={s} position={[s * 0.0285, 0, 0.0082]}>
          <mesh material={paintMat('#d8d5cd', 0.5)}>
            <circleGeometry args={[0.0205, 32]} />
          </mesh>
          <mesh position={[0, 0, 0.0002]} material={paintMat('#ebe9e3', 0.5)}>
            <circleGeometry args={[0.0188, 32]} />
          </mesh>
          {[-1, 1].map((x) => (
            <mesh key={x} position={[x * 0.0095, 0, 0.0004]} material={gapMat()}>
              <circleGeometry args={[0.0026, 14]} />
            </mesh>
          ))}
          {[-1, 1].map((y) => (
            <mesh key={y} position={[0, y * 0.0165, 0.0005]} material={chromeMat()}>
              <planeGeometry args={[0.0045, 0.0032]} />
            </mesh>
          ))}
        </group>
      ))}
    </>
  );
}

/** 문 옆 스위치와 침대·책상 곁 콘센트. 클릭·충돌·저장 대상이 아닌 순수 장식 */
export function WallFixtures({ room, openings, furniture, frames }: { room: Room; openings: Opening[]; furniture: Furniture[]; frames: WallFrame[] }) {
  const fixtures = useMemo(() => pickFixtures(room, openings, furniture, frames), [room, openings, furniture, frames]);
  return (
    <>
      {fixtures.map((f, i) => {
        const t = wallTransform(f.wall, room);
        return (
          <WallSide key={`${f.kind}-${i}`} position={t.position} rotationY={t.rotationY}>
            <DecorLayer>
              <group position={[M(t.flip ? t.length - f.along : f.along), M(f.height), 0]}>
                <Merged>{f.kind === 'switch' ? <SwitchPlate /> : <OutletPlate />}</Merged>
              </group>
            </DecorLayer>
          </WallSide>
        );
      })}
    </>
  );
}
