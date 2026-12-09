// Cockpit coordinates use the Blender export's body axes (right, forward, up).
const COCKPITS = {
  highWing: {
    url: '/models/high-wing-cockpit.glb',
    seat: [-.204, -1.007, 1.485],
    height: .384,
    lookRight: .09611,
    lookDown: .055,
    propeller: true
  },
  fighter: {
    url: '/models/hornet-cockpit.glb',
    seat: [0, -.42, 1.52],
    height: 0,
    lookRight: 0,
    lookDown: .09,
    propeller: false
  }
};
const VERTICAL_SLOPE = .465;

export function hasPilotCockpit(kind) {
  return Object.hasOwn(COCKPITS, kind);
}

export function pilotCameraFov(aspect) {
  // Cesium measures FOV across the longer side. Keep the instruments in view on portrait screens.
  const slope = aspect >= 1
    ? Math.min(.98, Math.max(.58, VERTICAL_SLOPE * aspect))
    : Math.min(.87, VERTICAL_SLOPE / aspect);
  return 2 * Math.atan(slope);
}

export function createPilotCockpit(C, scene, getPropeller, surfacePrimitives, kind = 'highWing') {
  const {url, seat, height, lookRight, lookDown, propeller} = COCKPITS[kind];
  let model, loading = false, requested = false, destroyed = false;
  let pivot, blades, blur;
  const reduceMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const rotation = new C.Matrix3();
  const spin = new C.Matrix4();

  function load() {
    loading = true;
    C.Model.fromGltfAsync({
      url,
      // The export already uses right, forward and up once glTF's Y-up is corrected.
      forwardAxis: C.Axis.X,
      show: false,
      allowPicking: false,
      incrementallyLoadTextures: false,
      shadows: C.ShadowMode.DISABLED,
      environmentMapOptions: {enabled: false},
      enableVerticalExaggeration: false
    }).then(loaded => {
      if (destroyed || scene.isDestroyed()) {
        loaded.destroy();
        return;
      }
      model = scene.primitives.add(loaded);
      surfacePrimitives.push(model);
      if (propeller) {
        model.readyEvent.addEventListener(() => {
          pivot = model.getNode('CockpitPropeller');
          blades = model.getNode('CockpitBlades');
          blur = model.getNode('CockpitPropellerBlur');
        });
      }
      model.errorEvent.addEventListener(error => {
        console.warn('FlyAtlas cockpit could not be rendered:', error);
        queueMicrotask(removeModel);
      });
    }).catch(error => {
      console.warn('FlyAtlas cockpit could not be loaded:', error);
    }).finally(() => { loading = false; });
  }

  function removeModel() {
    if (!model) return;
    const index = surfacePrimitives.indexOf(model);
    if (index >= 0) surfacePrimitives.splice(index, 1);
    if (!scene.isDestroyed()) scene.primitives.remove(model);
    model = pivot = blades = blur = undefined;
  }

  return {
    setVisible(value) {
      if (value && !requested && !model && !loading) load();
      requested = value;
      const visible = Boolean(value && model?.ready && (!propeller || (pivot && blades && blur)));
      if (model) model.show = visible;
      return visible;
    },
    view({enu, convert}, offset) {
      const floor = offset + height;
      const right = convert(1, 0, 0), forward = convert(0, 1, 0), up = convert(0, 0, 1);
      const axes = new C.Matrix3(right.x, forward.x, up.x, right.y, forward.y, up.y, right.z, forward.z, up.z);
      const local = C.Matrix4.fromRotationTranslation(axes, convert(0, 0, floor));
      C.Matrix4.multiply(enu, local, model.modelMatrix);

      if (propeller) {
        const {angle, rpm} = getPropeller();
        const fast = rpm >= 1350;
        blades.show = !fast;
        blur.show = fast;
        // The propeller shaft exports as local -Z in the glTF node.
        C.Matrix3.fromRotationZ(reduceMotion ? 0 : -angle, rotation);
        C.Matrix4.fromRotationTranslation(rotation, C.Cartesian3.ZERO, spin);
        pivot.matrix = C.Matrix4.multiply(pivot.originalMatrix, spin, spin);
      }

      const sinRight = Math.sin(lookRight), cosRight = Math.cos(lookRight);
      const sinDown = Math.sin(lookDown), cosDown = Math.cos(lookDown);
      return {
        destination: C.Matrix4.multiplyByPoint(enu, convert(seat[0], seat[1], floor + seat[2]), new C.Cartesian3()),
        orientation: {
          direction: C.Matrix4.multiplyByPointAsVector(enu, convert(sinRight * cosDown, cosRight * cosDown, -sinDown), new C.Cartesian3()),
          up: C.Matrix4.multiplyByPointAsVector(enu, convert(sinRight * sinDown, cosRight * sinDown, cosDown), new C.Cartesian3())
        }
      };
    },
    destroy() {
      destroyed = true;
      removeModel();
    }
  };
}
