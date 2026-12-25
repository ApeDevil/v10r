#![no_std]
extern crate alloc;

use alloc::alloc::alloc_zeroed;
use core::alloc::Layout;

#[global_allocator]
static HEAP: PageHeap = PageHeap;

struct PageHeap;

unsafe impl core::alloc::GlobalAlloc for PageHeap {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let pages = layout.size().div_ceil(65536);
        let first = core::arch::wasm32::memory_grow(0, pages);
        if first == usize::MAX { core::ptr::null_mut() } else { (first * 65536) as *mut u8 }
    }
    unsafe fn dealloc(&self, _: *mut u8, _: Layout) {}
}

#[panic_handler]
fn halt(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

#[no_mangle]
pub extern "C" fn reserve(bytes: usize) -> *mut u8 {
    unsafe { alloc_zeroed(Layout::from_size_align_unchecked(bytes, 16)) }
}

#[no_mangle]
pub unsafe extern "C" fn grayscale(pixels: *mut u8, bytes: usize) {
    for px in core::slice::from_raw_parts_mut(pixels, bytes).chunks_exact_mut(4) {
        let y = ((px[0] as u32 * 77 + px[1] as u32 * 151 + px[2] as u32 * 28) >> 8) as u8;
        px[0] = y;
        px[1] = y;
        px[2] = y;
    }
}

#[no_mangle]
pub unsafe extern "C" fn sliding_blur(
    source: *const u8,
    target: *mut u8,
    columns: *mut u32,
    width: usize,
    height: usize,
    radius: usize,
) {
    let stride = width * 4;
    let source = core::slice::from_raw_parts(source, stride * height);
    let target = core::slice::from_raw_parts_mut(target, stride * height);
    let columns = core::slice::from_raw_parts_mut(columns, stride);
    let taps = ((2 * radius + 1) * (2 * radius + 1)) as u32;
    let row = |y: isize| {
        let start = y.clamp(0, height as isize - 1) as usize * stride;
        &source[start..start + stride]
    };
    let r = radius as isize;
    columns.fill(0);
    for dy in -r..=r {
        for (sum, &value) in columns.iter_mut().zip(row(dy)) {
            *sum += value as u32;
        }
    }
    for y in 0..height {
        let out = &mut target[y * stride..(y + 1) * stride];
        let mut sums = [0u32; 4];
        for dx in -r..=r {
            let x = dx.clamp(0, width as isize - 1) as usize * 4;
            for c in 0..4 {
                sums[c] += columns[x + c];
            }
        }
        for x in 0..width {
            let entering = (x + radius + 1).min(width - 1) * 4;
            let leaving = x.saturating_sub(radius) * 4;
            for c in 0..4 {
                out[x * 4 + c] = (sums[c] / taps) as u8;
                sums[c] = sums[c] + columns[entering + c] - columns[leaving + c];
            }
        }
        let (entering, leaving) = (row(y as isize + r + 1), row(y as isize - r));
        for ((sum, &add), &drop) in columns.iter_mut().zip(entering).zip(leaving) {
            *sum = *sum + add as u32 - drop as u32;
        }
    }
}
