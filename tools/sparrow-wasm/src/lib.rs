use jagua_rs::io::import::Importer;
use jagua_rs::probs::spp::io::ext_repr::ExtSPInstance;
use rand::rngs::Xoshiro256PlusPlus;
use rand::SeedableRng;
use serde::Serialize;
use sparrow::config::{ShrinkDecayStrategy, DEFAULT_SPARROW_CONFIG};
use sparrow::consts::{DEFAULT_FAIL_DECAY_RATIO_CMPR, DEFAULT_MAX_CONSEQ_FAILS_EXPL};
use sparrow::optimizer::optimize;
use sparrow::util::listener::DummySolListener;
use sparrow::util::terminator::BasicTerminator;
use sparrow::EPOCH;
use std::time::Duration;
use wasm_bindgen::prelude::*;

#[derive(Serialize)]
struct WasmPlacement {
    item_id: u64,
    x: f32,
    y: f32,
    rotation_deg: f32,
    reflected: bool,
}

#[derive(Serialize)]
struct WasmSolveOutput {
    strip_width: f32,
    density: f32,
    utilization_pct: f32,
    placements: Vec<WasmPlacement>,
}

/// Giải bài toán giác sơ đồ vải 2D (Strip Packing) bằng lõi JeroenGar/sparrow (jagua-rs 2.0.0)
/// chạy 100% single-threaded WebAssembly (không yêu cầu SharedArrayBuffer / COOP-COEP).
///
/// `instance_json`: chuỗi JSON theo chuẩn `ExtSPInstance` của jagua-rs 2.0.0 (đơn vị: cm).
#[wasm_bindgen]
pub fn solve_strip_packing_json(
    instance_json: &str,
    explore_secs: u32,
    compress_secs: u32,
    seed: u64,
    early_termination: bool,
) -> Result<String, JsValue> {
    let ext_instance: ExtSPInstance = serde_json::from_str(instance_json)
        .map_err(|e| JsValue::from_str(&format!("Lỗi parse ExtSPInstance JSON: {e}")))?;

    let mut config = DEFAULT_SPARROW_CONFIG;
    let exp_s = explore_secs.max(1) as u64;
    let cmp_s = compress_secs.max(1) as u64;
    config.expl_cfg.time_limit = Duration::from_secs(exp_s);
    config.cmpr_cfg.time_limit = Duration::from_secs(cmp_s);
    config.expl_cfg.separator_config.n_workers = 1;
    config.cmpr_cfg.separator_config.n_workers = 1;
    config.expl_cfg.separator_config.log_level = log::Level::Error;
    config.cmpr_cfg.separator_config.log_level = log::Level::Error;

    // Tối ưu thông số cho thời gian chạy nhanh trên trình duyệt (10-30s)
    config.expl_cfg.separator_config.iter_no_imprv_limit = 160;
    config.cmpr_cfg.separator_config.iter_no_imprv_limit = 90;
    config.poly_simpl_tolerance = Some(0.02); // 0.2 mm simplification tolerance (cm) for crisp & fast nesting

    if early_termination {
        config.expl_cfg.max_conseq_failed_attempts = Some(DEFAULT_MAX_CONSEQ_FAILS_EXPL);
        config.cmpr_cfg.shrink_decay =
            ShrinkDecayStrategy::FailureBased(DEFAULT_FAIL_DECAY_RATIO_CMPR);
    }

    let importer = Importer::new(
        config.cde_config,
        config.poly_simpl_tolerance,
        config.narrow_concavity_cutoff_ratio,
    );
    let instance = jagua_rs::probs::spp::io::import_instance(&importer, &ext_instance)
        .map_err(|e| JsValue::from_str(&format!("Lỗi import hình học jagua-rs: {e}")))?;

    let rng = Xoshiro256PlusPlus::seed_from_u64(seed);
    let mut listener = DummySolListener;
    let mut terminator = BasicTerminator::new();

    let solution = optimize(
        instance,
        rng,
        &mut listener,
        &mut terminator,
        &config.expl_cfg,
        &config.cmpr_cfg,
        None,
    )
    .map_err(|e| JsValue::from_str(&format!("Lỗi tối ưu Sparrow: {e}")))?;

    let ext_sol = jagua_rs::probs::spp::io::export(&solution, *EPOCH);

    let placements: Vec<WasmPlacement> = ext_sol
        .layout
        .placed_items
        .into_iter()
        .map(|pi| {
            let (tx, ty) = pi.transformation.translation;
            WasmPlacement {
                item_id: pi.item_id,
                x: tx,
                y: ty,
                // jagua-rs 2.0.0 ExtTransformation.rotation is ALREADY in degrees!
                rotation_deg: pi.transformation.rotation,
                reflected: pi.transformation.reflected,
            }
        })
        .collect();

    let out = WasmSolveOutput {
        strip_width: ext_sol.strip_width,
        density: ext_sol.density,
        utilization_pct: ext_sol.density * 100.0,
        placements,
    };

    serde_json::to_string(&out)
        .map_err(|e| JsValue::from_str(&format!("Lỗi serialize kết quả JSON: {e}")))
}

#[wasm_bindgen]
pub fn sparrow_wasm_version() -> String {
    "sparrow-0.3.0+jagua-rs-2.0.0-wasm".to_string()
}
