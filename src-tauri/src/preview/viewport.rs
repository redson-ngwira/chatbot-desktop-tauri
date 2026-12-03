use serde::Deserialize;
use tauri::{LogicalSize, PhysicalSize, WebviewWindow};

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum Preset {
    Phone,
    Tablet,
    Desktop,
}

impl Preset {
    pub(super) fn size(self) -> LogicalSize<f64> {
        match self {
            Self::Phone => LogicalSize::new(390.0, 700.0),
            Self::Tablet => LogicalSize::new(768.0, 740.0),
            Self::Desktop => LogicalSize::new(1200.0, 800.0),
        }
    }

    pub(super) fn apply(self, window: &WebviewWindow) -> tauri::Result<()> {
        if window.is_maximized()? {
            window.unmaximize()?;
        }
        window.set_size(self.size())
    }
}

pub(super) fn report(size: PhysicalSize<u32>, scale: f64) -> super::PreviewEvent {
    let size = size.to_logical::<u32>(scale);
    super::PreviewEvent::Viewport {
        width: size.width,
        height: size.height,
    }
}
