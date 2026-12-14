;; Física de partículas de Astrix Motion (WebAssembly).
;; Cada partícula ocupa 8 f32 (32 bytes) en la memoria lineal:
;;   0:x 1:y 2:vx 3:vy 4:edad 5:vida 6:tamaño 7:viva(1/0)
;; JS escribe las partículas nuevas (emisión determinista con semilla) y llama a step()
;; en pasos fijos; así se puede saltar a cualquier segundo re-simulando desde 0.
(module
  (memory (export "memory") 4)            ;; 4 páginas = 256 KB = 8192 partículas
  (global $STRIDE i32 (i32.const 32))

  (func (export "capacity") (result i32) (i32.const 8192))

  ;; Borra n partículas (las marca como muertas).
  (func (export "reset") (param $n i32)
    (local $i i32)
    (block $done (loop $l
      (br_if $done (i32.ge_u (local.get $i) (local.get $n)))
      (f32.store offset=28 (i32.mul (local.get $i) (global.get $STRIDE)) (f32.const 0))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $l))))

  ;; Avanza la simulación dt segundos. Devuelve cuántas partículas siguen vivas.
  (func (export "step")
    (param $n i32) (param $dt f32)
    (param $gx f32) (param $gy f32) (param $drag f32)
    (param $ax f32) (param $ay f32) (param $attract f32) (param $swirl f32)
    (param $floor f32) (param $bounce f32)
    (result i32)
    (local $i i32) (local $p i32) (local $alive i32)
    (local $x f32) (local $y f32) (local $vx f32) (local $vy f32) (local $age f32)
    (local $dx f32) (local $dy f32) (local $d f32) (local $f f32) (local $s f32) (local $damp f32)
    (local.set $damp (f32.max (f32.const 0) (f32.sub (f32.const 1) (f32.mul (local.get $drag) (local.get $dt)))))
    (block $done (loop $l
      (br_if $done (i32.ge_u (local.get $i) (local.get $n)))
      (local.set $p (i32.mul (local.get $i) (global.get $STRIDE)))
      (if (f32.gt (f32.load offset=28 (local.get $p)) (f32.const 0))
        (then
          (local.set $age (f32.add (f32.load offset=16 (local.get $p)) (local.get $dt)))
          (f32.store offset=16 (local.get $p) (local.get $age))
          (if (f32.ge (local.get $age) (f32.load offset=20 (local.get $p)))
            (then (f32.store offset=28 (local.get $p) (f32.const 0)))
            (else
              (local.set $x (f32.load (local.get $p)))
              (local.set $y (f32.load offset=4 (local.get $p)))
              (local.set $vx (f32.load offset=8 (local.get $p)))
              (local.set $vy (f32.load offset=12 (local.get $p)))
              ;; atractor + remolino alrededor de (ax, ay)
              (local.set $dx (f32.sub (local.get $ax) (local.get $x)))
              (local.set $dy (f32.sub (local.get $ay) (local.get $y)))
              (local.set $d (f32.sqrt (f32.add (f32.add (f32.mul (local.get $dx) (local.get $dx)) (f32.mul (local.get $dy) (local.get $dy))) (f32.const 100))))
              (local.set $f (f32.div (f32.mul (local.get $attract) (local.get $dt)) (local.get $d)))
              (local.set $s (f32.div (f32.mul (local.get $swirl) (local.get $dt)) (local.get $d)))
              (local.set $vx (f32.add (local.get $vx) (f32.sub (f32.mul (local.get $dx) (local.get $f)) (f32.mul (local.get $dy) (local.get $s)))))
              (local.set $vy (f32.add (local.get $vy) (f32.add (f32.mul (local.get $dy) (local.get $f)) (f32.mul (local.get $dx) (local.get $s)))))
              ;; gravedad / viento y rozamiento
              (local.set $vx (f32.mul (f32.add (local.get $vx) (f32.mul (local.get $gx) (local.get $dt))) (local.get $damp)))
              (local.set $vy (f32.mul (f32.add (local.get $vy) (f32.mul (local.get $gy) (local.get $dt))) (local.get $damp)))
              (local.set $x (f32.add (local.get $x) (f32.mul (local.get $vx) (local.get $dt))))
              (local.set $y (f32.add (local.get $y) (f32.mul (local.get $vy) (local.get $dt))))
              ;; suelo con rebote
              (if (i32.and (f32.gt (local.get $floor) (f32.const 0)) (f32.gt (local.get $y) (local.get $floor)))
                (then
                  (local.set $y (local.get $floor))
                  (local.set $vy (f32.mul (f32.neg (local.get $vy)) (local.get $bounce)))))
              (f32.store (local.get $p) (local.get $x))
              (f32.store offset=4 (local.get $p) (local.get $y))
              (f32.store offset=8 (local.get $p) (local.get $vx))
              (f32.store offset=12 (local.get $p) (local.get $vy))
              (local.set $alive (i32.add (local.get $alive) (i32.const 1)))))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $l)))
    (local.get $alive))
)
