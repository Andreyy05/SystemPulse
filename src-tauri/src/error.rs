//! Application error type.
//!
//! Every fallible Tauri command returns [`AppResult`]. `AppError` serializes to a
//! stable `{ code, message }` object so the frontend can branch on `code`
//! instead of parsing strings.

use serde::{ser::SerializeStruct, Serialize, Serializer};

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("Process {0} was not found (it may have already exited)")]
    ProcessNotFound(u32),

    #[error("Process {0} is protected and cannot be terminated from SysPulse")]
    ProtectedProcess(u32),

    #[error("The operating system refused to terminate process {0} (insufficient permissions?)")]
    KillFailed(u32),

    #[error("Invalid configuration: {0}")]
    InvalidConfig(String),

    #[error("System information unavailable: {0}")]
    Sysinfo(String),

    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),

    #[error("Serialization error: {0}")]
    Json(#[from] serde_json::Error),

    #[error("Tauri error: {0}")]
    Tauri(#[from] tauri::Error),

    #[error(transparent)]
    Other(#[from] anyhow::Error),
}

impl AppError {
    /// Machine-readable error code consumed by the frontend.
    pub fn code(&self) -> &'static str {
        match self {
            AppError::ProcessNotFound(_) => "PROCESS_NOT_FOUND",
            AppError::ProtectedProcess(_) => "PROTECTED_PROCESS",
            AppError::KillFailed(_) => "KILL_FAILED",
            AppError::InvalidConfig(_) => "INVALID_CONFIG",
            AppError::Sysinfo(_) => "SYSINFO",
            AppError::Io(_) => "IO",
            AppError::Json(_) => "JSON",
            AppError::Tauri(_) => "TAURI",
            AppError::Other(_) => "INTERNAL",
        }
    }
}

impl From<sysinfo::Error> for AppError {
    fn from(err: sysinfo::Error) -> Self {
        AppError::Sysinfo(err.to_string())
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut s = serializer.serialize_struct("AppError", 2)?;
        s.serialize_field("code", self.code())?;
        s.serialize_field("message", &self.to_string())?;
        s.end()
    }
}

pub type AppResult<T> = Result<T, AppError>;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serializes_app_error_with_code_and_message() {
        let err = AppError::ProtectedProcess(4);
        let json = serde_json::to_value(&err).expect("serialize AppError");
        assert_eq!(json["code"], "PROTECTED_PROCESS");
        assert!(json["message"].as_str().unwrap().contains("4"));
    }
}