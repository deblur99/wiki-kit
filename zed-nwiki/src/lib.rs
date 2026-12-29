use std::fs;
use std::path::PathBuf;

use zed_extension_api as zed;

struct NwikiExtension {
    lsp_script: Option<String>,
}

impl NwikiExtension {
    fn resolve_lsp(&mut self, worktree: &zed::Worktree) -> Option<String> {
        if let Some(path) = self.lsp_script.clone() {
            if fs::metadata(&path).is_ok() {
                return Some(path);
            }
        }

        if let Some(path) = worktree.which("nwiki-lsp") {
            return Some(path);
        }

        let root = worktree.root_path();
        let candidates = [PathBuf::from(&root).join("nwiki-lsp/bin/nwiki-lsp.js")];
        for candidate in candidates {
            if candidate.is_file() {
                let abs = candidate.to_string_lossy().to_string();
                self.lsp_script = Some(abs.clone());
                return Some(abs);
            }
        }

        None
    }
}

impl zed::Extension for NwikiExtension {
    fn new() -> Self {
        Self { lsp_script: None }
    }

    fn language_server_command(
        &mut self,
        language_server_id: &zed::LanguageServerId,
        worktree: &zed::Worktree,
    ) -> zed::Result<zed::Command> {
        if language_server_id.as_ref() != "nwiki-lsp" {
            return Err("unknown language server".to_string());
        }

        let script = self
            .resolve_lsp(worktree)
            .ok_or_else(|| "nwiki-lsp not found (run zed-nwiki npm run prepare:dev)".to_string())?;

        let node = worktree.which("node").unwrap_or_else(|| "node".to_string());

        Ok(zed::Command {
            command: node,
            args: vec![script],
            env: Default::default(),
        })
    }
}

zed::register_extension!(NwikiExtension);