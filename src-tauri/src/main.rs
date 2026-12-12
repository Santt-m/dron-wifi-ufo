// Tauri es sólo la ventana. Toda la lógica vive en el backend Node (server/).
//
// - Desarrollo (`npm run tauri dev`): `npm run dev` levanta backend + Vite y la ventana abre Vite.
// - Instalada (`npm run tauri build`): esta cáscara arranca `node server/index.js` desde los
//   recursos de la app, espera a que responda y abre la ventana en http://localhost:5199.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::net::TcpStream;
use std::process::{Child, Command};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};

const PUERTO: u16 = 5199;

struct Backend(Mutex<Option<Child>>);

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

fn main() {
    let app = tauri::Builder::default()
        .manage(Backend(Mutex::new(None)))
        .setup(|app| {
            let url = if cfg!(debug_assertions) {
                WebviewUrl::App("index.html".into())
            } else {
                let recursos = app.path().resource_dir()?;
                let datos = app.path().app_data_dir()?;
                let hijo = Command::new("node")
                    .arg(recursos.join("server").join("index.js"))
                    .env("DRON_PORT", PUERTO.to_string())
                    .env("DRON_WEB", recursos.join("dist"))
                    .env("DRON_DATA", &datos)
                    .spawn()
                    .map_err(|e| format!("No pude arrancar Node (¿está instalado?): {e}"))?;
                *app.state::<Backend>().0.lock().unwrap() = Some(hijo);
                if !esperar_puerto(PUERTO, Duration::from_secs(10)) {
                    return Err("El backend Node no respondió".into());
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
            // SIGTERM: el backend aterriza el dron si está volando y después termina.
            if let Some(mut hijo) = app.state::<Backend>().0.lock().unwrap().take() {
                let _ = Command::new("kill").arg("-TERM").arg(hijo.id().to_string()).status();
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
