// Windows 發行版隱藏多餘的黑色主控台視窗
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    aqua_luna_lib::run();
}
