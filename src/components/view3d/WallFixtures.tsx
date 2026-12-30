import { useEffect, useMemo } from 'react';
import { MeshBasicMaterial } from 'three';
import { PLATE, pickFixtures } from '../../lib/fixtures';
import { canvasTexture } from '../../lib/textures';
import { roomItems } from '../../lib/veranda';
import { plateLift } from '../../lib/wallRelief';
import type { Furniture, Opening, Room, WallFrame } from '../../types/layout';
import { M, wallTransform } from './coords';
import { chromeMat, gapMat, paintMat } from './materials';
import { Merged } from './Merged';
import { DecorLayer, RBox, WallSide } from './parts';
import { usePatternOf } from './wallPattern';

/** 조명 스위치(2구): 얇은 판 + 살짝 눌린 두 버튼. 원점 = 판 가운데, +z = 방 안쪽 */
function SwitchPlate() {
  const [w, h] = [M(PLATE.switch.w), M(PLATE.switch.h)];
  return (
    <>
      <RBox args={[w, h, 0.008]} radius={0.0028} position={[0, 0, 0.004]} material={paintMat('#f6f5f1', 0.5)} castShadow={false} />
      <mesh position={[0, 0, 0.0082]} material={gapMat()}>
        <planeGeometry args={[0.0565, 0.0745]} />
      </mesh>
      {[-1, 1].map((s) => (
        <RBox key={s} args={[0.0272, 0.073, 0.006]} radius={0.002} position={[s * 0.0141, 0, 0.0088]} rotation={[s * 0.035, 0, 0]} material={paintMat('#fbfaf7', 0.32)} castShadow={false} />
      ))}
    </>
  );
}

/** 온도조절기의 작은 LCD: 실내 온도와 난방 표시 */
function drawLcd(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  [c.width, c.height] = [256, 160];
  const g = c.getContext('2d')!;
  g.fillStyle = '#15191c';
  g.fillRect(0, 0, 256, 160);
  g.fillStyle = '#cfe0de';
  g.textBaseline = 'middle';
  g.font = '300 92px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
  g.fillText('23', 34, 72);
  g.font = '400 34px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
  g.fillText('°C', 142, 50);
  g.fillStyle = '#d99a5b';
  g.fillRect(36, 130, 56, 6);
  g.fillStyle = '#4a5557';
  g.fillRect(98, 130, 122, 6);
  return c;
}

/** 초슬림 온도조절기: 무광 화이트 판 + 작은 LCD + 터치 버튼 자국 */
function Thermostat() {
  const [w, h] = [M(PLATE.thermostat.w), M(PLATE.thermostat.h)];
  const lcd = useMemo(() => {
    const map = canvasTexture(drawLcd());
    // 은은한 화면: 밤에도 혼자 튀지 않게 어둡게
    return { map, material: new MeshBasicMaterial({ map, color: '#8d8d8d' }) };
  }, []);
  useEffect(
    () => () => {
      lcd.map.dispose();
      lcd.material.dispose();
    },
    [lcd],
  );
  return (
    <>
      <RBox args={[w, h, 0.011]} radius={0.004} position={[0, 0, 0.0055]} material={paintMat('#f6f5f1', 0.5)} castShadow={false} />
      <mesh position={[0, 0.011, 0.0113]} material={lcd.material}>
        <planeGeometry args={[0.056, 0.035]} />
      </mesh>
      {[-1, 0, 1].map((x) => (
        <mesh key={x} position={[x * 0.02, -0.0265, 0.0113]} material={paintMat('#c9c7c0', 0.6)}>
          <circleGeometry args={[0.0022, 14]} />
        </mesh>
      ))}
    </>
  );
}

const MODEL = { switch: SwitchPlate, thermostat: Thermostat, outlet: OutletPlate };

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

/** 문 옆 스위치·온도조절기와 벽 아래 콘센트. 클릭·충돌·저장 대상이 아닌 순수 장식. 가구가 가리면 그 설비만 숨김 */
export function WallFixtures({ room, openings, furniture, frames }: { room: Room; openings: Opening[]; furniture: Furniture[]; frames: WallFrame[] }) {
  const patternOf = usePatternOf();
  const fixtures = useMemo(() => pickFixtures(room, openings, roomItems(furniture, room), frames, patternOf), [room, openings, furniture, frames, patternOf]);
  return (
    <>
      {fixtures.map((f) => {
        const Model = MODEL[f.kind];
        const t = wallTransform(f.wall, room);
        return (
          <WallSide key={`${f.kind}-${f.wall}-${f.along}`} position={t.position} rotationY={t.rotationY}>
            <DecorLayer>
              <group position={[M(t.flip ? t.length - f.along : f.along), M(f.height), M(plateLift(patternOf(f.wall)))]}>
                <Merged>
                  <Model />
                </Merged>
              </group>
            </DecorLayer>
          </WallSide>
        );
      })}
    </>
  );
}
