use std::io::{Read, Write};

fn main() {
    let mut buf = Vec::new();
    std::io::stdin().read_to_end(&mut buf).unwrap();
    let i = buf.iter().position(|v| *v == 10).unwrap();
    let p = serde_json::from_slice(&buf[..i]).unwrap();
    let rows = catyq_import::parse(&buf[i + 1..], &p);
    std::io::stdout()
        .write_all(&serde_json::to_vec(&rows).unwrap())
        .unwrap();
}
