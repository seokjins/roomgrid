import { GLSL3, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, type IUniform, type Material, type WebGLRenderTarget, type WebGLRenderer } from 'three';

/** 화면 전체를 덮는 계산(풀스크린 패스)용 재질. several = 그림 여러 장을 한 번에 그림 (출력은 셰이더가 직접 선언) */
export const pass = (fragmentShader: string, uniforms: Record<string, IUniform>, several = false) =>
  new ShaderMaterial({
    ...(several && { glslVersion: GLSL3 }),
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader,
    uniforms,
    blending: NoBlending,
    depthTest: false,
    depthWrite: false,
  });

/** 풀스크린 패스를 그리는 판 하나 */
export class Screen {
  private geometry = new PlaneGeometry(2, 2);
  private mesh = new Mesh(this.geometry);
  private scene = new Scene().add(this.mesh);
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor(private gl: WebGLRenderer) {
    this.mesh.frustumCulled = false;
  }

  draw(material: Material, target: WebGLRenderTarget | null) {
    this.mesh.material = material;
    this.gl.setRenderTarget(target);
    this.gl.render(this.scene, this.camera);
    this.gl.setRenderTarget(null);
  }

  /**
   * 셰이더를 미리 준비 (그리지는 않음). check 는 그만둬야 할 때 오류를 던짐.
   * three 의 compileAsync 는 기다리는 도중에 재질을 버리면 타이머 안에서 오류를 내고 끝나지 않아 직접 기다림
   */
  async compile(materials: Material[], check: () => void) {
    const scene = new Scene();
    for (const m of materials) scene.add(new Mesh(this.geometry, m));
    this.gl.compile(scene, this.camera);
    for (const m of materials) {
      while (!(this.gl.properties.get(m) as { currentProgram: { isReady(): boolean } }).currentProgram.isReady()) {
        await new Promise((done) => window.setTimeout(done, 20));
        check();
      }
    }
  }

  dispose() {
    this.geometry.dispose();
  }
}
