// Tauri es sólo la ventana. Toda la lógica vive en el backend Node (server/).
//
// - Desarrollo (`npm run tauri dev`): `npm run dev` levanta backend + Vite y la ventana abre Vite.
// - Instalada (`npm run tauri build`): esta cáscara arranca el backend con el Node que viene adentro
//   de la app (o el del sistema si no está), le pasa el ffmpeg incluido, espera a que responda y abre
//   la ventana en http://localhost:5199. Al cerrar, le pide al backend que termine (aterriza si vuela).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};

const PUERTO: u16 = 5199;

struct Backend {
    hijo: Mutex<Option<Child>>,
    token: String,
}

fn esperar_puerto(puerto: u16, max: Duration) -> bool {
    let inicio = Instant::now();
    while inicio.elapsed() < max {
        if TcpStream::connect(("127.0.0.1", puerto)).is_ok() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(150));
    }
    false
}

/// Un binario incluido en la app ("externalBin"): queda al lado del ejecutable.
fn incluido(nombre: &str) -> Option<PathBuf> {
    let dir = std::env::current_exe().ok()?.parent()?.to_path_buf();
    let ruta = dir.join(format!("{nombre}{}", std::env::consts::EXE_SUFFIX));
    ruta.exists().then_some(ruta)
}

/// Clave para que sólo esta ventana pueda pedirle al backend que termine.
fn token_nuevo() -> String {
    let t = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos();
    format!("{t:x}{:x}", std::process::id())
}

/// Le pide al backend que se cierre de forma ordenada (aterriza el dron si está volando).
fn pedir_salida(token: &str) {
    if let Ok(mut s) = TcpStream::connect(("127.0.0.1", PUERTO)) {
        let _ = s.set_read_timeout(Some(Duration::from_secs(2)));
        let pedido = format!(
            "POST /api/salir HTTP/1.1\r\nHost: localhost\r\nX-Dron-Token: {token}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
        );
        if s.write_all(pedido.as_bytes()).is_ok() {
            let mut basura = [0u8; 256];
            let _ = s.read(&mut basura);
        }
    }
}

fn arrancar_backend(app: &tauri::App, token: &str) -> Result<Child, String> {
    let recursos = app.path().resource_dir().map_err(|e| e.to_string())?;
    let datos = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let node = incluido("node").unwrap_or_else(|| PathBuf::from("node"));
    let mut cmd = Command::new(&node);
    cmd.arg(recursos.join("server").join("index.js"))
        .env("DRON_PORT", PUERTO.to_string())
        .env("DRON_WEB", recursos.join("dist"))
        .env("DRON_DATA", &datos)
        .env("DRON_TOKEN", token);
    if let Some(ffmpeg) = incluido("ffmpeg") {
        cmd.env("DRON_FFMPEG", ffmpeg);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000; // sin ventana de consola
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.spawn()
        .map_err(|e| format!("No pude arrancar el backend con {}: {e}", node.display()))
}

fn main() {
    let app = tauri::Builder::default()
        .manage(Backend { hijo: Mutex::new(None), token: token_nuevo() })
        .setup(|app| {
            let url = if cfg!(debug_assertions) {
                WebviewUrl::App("index.html".into())
            } else {
                let token = app.state::<Backend>().token.clone();
                let hijo = arrancar_backend(app, &token)?;
                *app.state::<Backend>().hijo.lock().unwrap() = Some(hijo);
                if !esperar_puerto(PUERTO, Duration::from_secs(15)) {
                    return Err("El backend no respondió".into());
                }
                WebviewUrl::External(format!("http://localhost:{PUERTO}").parse().unwrap())
            };
            WebviewWindowBuilder::new(app, "main", url)
                .title("Dron")
                .inner_size(1280.0, 800.0)
                .min_inner_size(900.0, 600.0)
                .build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error al iniciar la app");

    app.run(|app, evento| {
        if let RunEvent::Exit = evento {
            let estado = app.state::<Backend>();
            let hijo = estado.hijo.lock().unwrap().take();
            if let Some(mut hijo) = hijo {
                pedir_salida(&estado.token);
                let limite = Instant::now() + Duration::from_secs(3);
                while Instant::now() < limite {
                    if let Ok(Some(_)) = hijo.try_wait() {
                        return;
                    }
                    std::thread::sleep(Duration::from_millis(100));
                }
                let _ = hijo.kill();
            }
        }
    });
}
