//! No allocation, imports, I/O or external crates. The browser supplies observations.
#![no_std]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { loop {} }

const PLAYING: u32 = 1;
const PANEL: u32 = 2;
const UNIQUE: u32 = 4;
const ENABLED: u32 = 8;
const VISIBLE_CONTROL: u32 = 16;
const ALL: u32 = PLAYING | PANEL | UNIQUE | ENABLED | VISIBLE_CONTROL;

const AUTO: u32 = 1;
const EXCLUDED: u32 = 2;
const MANUAL: u32 = 4;
const REQUIRED_GAP_MS: u32 = 60_000;
const LEASE_MS: u32 = 4_000;

// Responses: 0 missing evidence, 1 manual only, 2 grant, 3 cooldown, 4 in flight.
// Age is saturated at u32::MAX by the browser. A reversed clock fails closed.
#[no_mangle]
pub extern "C" fn decide(observed: u32, options: u32, click_age: u32, lease_age: u32) -> u32 {
    if observed != ALL || options & !(AUTO | EXCLUDED | MANUAL) != 0 {
        return 0;
    }
    if options & MANUAL == 0 && options & (AUTO | EXCLUDED) != AUTO {
        return 1;
    }
    if lease_age < LEASE_MS { return 4; }
    if click_age < REQUIRED_GAP_MS { return 3; }
    2
}

// Validate the final DOM state *and* the lifetime of each one-shot grant.
#[no_mangle]
pub extern "C" fn commit(observed: u32, options: u32, lease_age: u32) -> u32 {
    (lease_age < LEASE_MS && decide(observed, options, u32::MAX, u32::MAX) == 2) as u32
}
