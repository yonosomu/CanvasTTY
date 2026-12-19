import { gardenAtlas } from "./gardenAtlas.ts";
import { INSTANCE_FLOATS, type createGardenBatch } from "./gardenBatch.ts";
import type { GardenViewport } from "./gardenScene.ts";

// Positions are local to the cached world rectangle. gl_VertexID supplies
// the four unit corners, leaving only per-instance data to upload.
const vertex = `#version 300 es
layout(location = 0) in vec4 originU;
layout(location = 1) in vec4 vAlphaKind;
layout(location = 2) in vec4 sprite;
layout(location = 3) in vec4 maskU;
layout(location = 4) in vec2 maskV;
uniform vec2 size;
out vec2 uv;
out vec2 mask;
flat out float alpha;
flat out float kind;
flat out float lengthPx;
void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 pos = originU.xy + originU.zw * p.x + vAlphaKind.xy * p.y;
  gl_Position = vec4(pos / size * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
  alpha = vAlphaKind.z;
  kind = vAlphaKind.w;
  mask = maskU.xy + maskU.zw * p.x + maskV * p.y;
  lengthPx = length(originU.zw) - 4.;
  uv = kind > 2.5 ? p : (sprite.xy + sprite.zw * p) / vec2(${gardenAtlas.width}., ${gardenAtlas.height}.);
}`;

const fragment = `#version 300 es
precision highp float;
uniform sampler2D atlas;
uniform bool light;
in vec2 uv;
in vec2 mask;
flat in float alpha;
flat in float kind;
flat in float lengthPx;
out vec4 color;
void main() {
  if (kind > 2.5) {
    // Rounded, antialiased 1.55 px stem. Each segment extends two units
    // past its endpoints to cover the join at every zoom.
    vec2 p = uv * vec2(lengthPx + 4., 4.) - 2.;
    p.x -= clamp(p.x, 0., lengthPx);
    float d = length(p);
    float coverage = clamp(.5 + (.775 - d) / max(.001, fwidth(d)), 0., 1.);
    color = vec4(180. / 255., 40. / 255., 67. / 255., 1.) * (alpha * coverage);
    return;
  }
  vec4 pixel = texture(atlas, uv);
  float opacity = alpha;
  if (kind < .5) {
    if (mask.x < 0. || mask.x > 1. || mask.y < 0.) discard;
    opacity *= clamp(5. * (1. - mask.y), 0., 1.);
  }
  if (light && kind < 1.5) {
    // The daylight CSS filter, applied to premultiplied colours.
    float luma = dot(pixel.rgb, vec3(.213, .715, .072));
    pixel.rgb = min(mix(vec3(luma), pixel.rgb, .97) * 1.12, vec3(pixel.a)) * .86 + .07 * pixel.a;
  }
  color = pixel * opacity;
}`;

/** Only the isolated performance harness opts in. Do not retain or export a
 * raw driver string. Missing diagnostic support must not disable rendering. */
function backend(gl: WebGL2RenderingContext) {
  try {
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
    if (typeof name !== "string" || !name.trim() || /masked|webkit webgl/i.test(name)) return "unknown";
    if (/swiftshader/i.test(name)) return "swiftshader";
    return /metal/i.test(name) ? "metal" : "other";
  } catch {
    return "unknown";
  }
}

/** One transient context for the garden, never a terminal context. */
export function createGardenDevice(canvas: HTMLCanvasElement, image: ImageBitmap) {
  if (image.width !== gardenAtlas.width || image.height !== gardenAtlas.height) {
    throw Error("Incomplete garden atlas");
  }
  const gl = canvas.getContext("webgl2", {
    alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true,
    preserveDrawingBuffer: false, failIfMajorPerformanceCaveat: true, powerPreference: "low-power"
  });
  if (!gl) throw Error("Garden acceleration unavailable");
  const release = gl.getExtension("WEBGL_lose_context");
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  const texture = gl.createTexture();
  const dispose = () => {
    if (gl.isContextLost()) return;
    gl.deleteBuffer(buffer);
    gl.deleteTexture(texture);
    gl.deleteProgram(program);
    release?.loseContext();
  };
  try {
    if (canvas.ownerDocument?.documentElement.dataset.gardenProbe === "true") {
      canvas.dataset.backend = backend(gl);
    }
    if (!program || !texture || !buffer || gl.getParameter(gl.MAX_TEXTURE_SIZE) < gardenAtlas.width) {
      throw Error("Insufficient WebGL resources for the garden");
    }
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw Error("Garden shader allocation failed");
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw Error(gl.getProgramInfoLog(program) || "Garden shader link failed");
    }
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 4);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.useProgram(program);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const size = gl.getUniformLocation(program, "size");
    const tone = gl.getUniformLocation(program, "light");
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (let i = 0; i < 5; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, i === 4 ? 2 : 4, gl.FLOAT, false, INSTANCE_FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    if (!size || !tone || gl.getError() !== gl.NO_ERROR) throw Error("Garden texture upload failed");

    let bytes = 0;
    return {
      draw(batch: ReturnType<typeof createGardenBatch>, area: GardenViewport, light: boolean) {
        const resized = canvas.width !== area.pixelsX || canvas.height !== area.pixelsY;
        if (resized) {
          canvas.width = area.pixelsX;
          canvas.height = area.pixelsY;
          if (gl.drawingBufferWidth !== area.pixelsX || gl.drawingBufferHeight !== area.pixelsY) {
            throw Error("Garden buffer unavailable");
          }
        }
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(size, area.width, area.height);
        gl.uniform1i(tone, Number(light));
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (!batch.count) return;
        const allocate = bytes < batch.data.byteLength;
        if (allocate) {
          bytes = batch.data.byteLength;
          gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.DYNAMIC_DRAW);
        }
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.data, 0, batch.count * INSTANCE_FLOATS);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, batch.count);
        // Keep driver readbacks out of ordinary frames.
        if ((allocate || resized) && gl.getError() !== gl.NO_ERROR) throw Error("Garden draw failed");
      },
      dispose
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
