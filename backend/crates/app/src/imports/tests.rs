use super::*;

#[test]
fn monthly_overlap_requires_review_and_preserves_multiplicity() {
    let date = chrono::NaiveDate::from_ymd_opt(2026, 1, 1).unwrap();
    let tx = Tx {
        date,
        posted: date.succ_opt(),
        batch: "first".into(),
        time: "11:20".into(),
        name: "Store".into(),
        amount: -10,
        ..Tx::default()
    };
    let other = Tx {
        name: "Other".into(),
        ..tx.clone()
    };
    let mut row = Row {
        date,
        posted: tx.posted,
        time: String::new(),
        name: tx.name.clone(),
        amount: -10,
        external: String::new(),
        headers: vec![],
        page: 1,
        line: 1,
    };
    let mut list = vec![&other, &tx];
    assert!(match_candidate(&mut list, &row, false).is_none());
    assert_eq!(match_candidate(&mut list, &row, true), Some(&tx));
    row.time = "11:21".into();
    assert!(match_candidate(&mut list, &row, true).is_none());
    row.time.clear();
    row.posted = Some(date);
    assert!(match_candidate(&mut list, &row, true).is_none());
    row.posted = tx.posted;
    assert_eq!(match_candidate(&mut list, &row, true), Some(&other));
    assert!(match_candidate(&mut list, &row, true).is_none());
}

#[test]
#[ignore = "Two local PDFs with the same account and a fully overlapping monthly period"]
fn check_local_statement_overlap() {
    fn parse_file(key: &str) -> Vec<Row> {
        let pdf = std::fs::read(std::env::var_os(key).expect("PDF path")).unwrap();
        catyq_import::parse(&pdf, &Profile::default()).unwrap()
    }
    let full = parse_file("CATYQ_TEST_CERTIFICATE");
    let monthly = parse_file("CATYQ_TEST_MONTHLY");
    for (old, new) in [(&full, &monthly), (&monthly, &full)] {
        let existing: Vec<Tx> = old
            .iter()
            .map(|r| Tx {
                date: r.date,
                posted: r.posted,
                amount: r.amount,
                time: r.time.clone(),
                name: r.name.clone(),
                batch: "prior".into(),
                ..Tx::default()
            })
            .collect();
        let mut groups = HashMap::new();
        for t in &existing {
            groups
                .entry((t.date, t.amount))
                .or_insert_with(Vec::new)
                .push(t);
        }
        let count = new
            .iter()
            .filter(|r| {
                groups
                    .get_mut(&(r.date, r.amount))
                    .and_then(|list| match_candidate(list, r, true))
                    .is_some()
            })
            .count();
        assert_eq!(count, monthly.len());
    }
}
