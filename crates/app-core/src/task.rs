//! Reusable FIFO scheduling and cooperative control for blocking work.
use std::sync::{
    Condvar, Mutex,
    atomic::{AtomicU8, Ordering},
};

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Slot {
    Waiting,
    Occupied,
    Idle,
}

/// Call under the queue lock and reserve the returned item before unlocking.
/// Paused workers retain their slot until they finish or acknowledge cancellation.
pub fn next<T>(items: &mut [T], limit: usize, state: impl Fn(&T) -> Slot) -> Option<&mut T> {
    if items
        .iter()
        .filter(|item| state(item) == Slot::Occupied)
        .count()
        >= limit
    {
        return None;
    }
    items.iter_mut().find(|item| state(item) == Slot::Waiting)
}

const RUN: u8 = 0;
const PAUSE: u8 = 1;
const STOP: u8 = 2;

#[derive(Default)]
pub struct Control {
    state: AtomicU8,
    gate: Mutex<()>,
    changed: Condvar,
}

impl Control {
    fn transition(&self, state: u8) {
        let _guard = self.gate.lock().unwrap_or_else(|e| e.into_inner());
        if self.state.load(Ordering::Acquire) != STOP {
            self.state.store(state, Ordering::Release);
            self.changed.notify_all();
        }
    }

    pub fn pause(&self, paused: bool) {
        self.transition(if paused { PAUSE } else { RUN });
    }
    pub fn cancel(&self) {
        self.transition(STOP);
    }

    /// Normal progress requires only an atomic read. Never call with the queue locked.
    pub fn checkpoint(&self) -> bool {
        if self.state.load(Ordering::Acquire) == RUN {
            return true;
        }
        let mut guard = self.gate.lock().unwrap_or_else(|e| e.into_inner());
        while self.state.load(Ordering::Acquire) == PAUSE {
            guard = self.changed.wait(guard).unwrap_or_else(|e| e.into_inner());
        }
        self.state.load(Ordering::Acquire) != STOP
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reserves_in_order_and_respects_limit() {
        let mut jobs = [Slot::Idle, Slot::Waiting, Slot::Waiting];
        *next(&mut jobs, 1, |s| *s).unwrap() = Slot::Occupied;
        assert!(jobs[1] == Slot::Occupied);
        assert!(next(&mut jobs, 1, |s| *s).is_none());
    }
    #[test]
    fn cancellation_wakes_paused_workers_and_is_final() {
        let task = Control::default();
        assert!(task.checkpoint());
        task.pause(true);
        std::thread::scope(|scope| {
            let worker = scope.spawn(|| task.checkpoint());
            task.cancel();
            task.pause(false);
            assert!(!worker.join().unwrap());
        });
    }
}
