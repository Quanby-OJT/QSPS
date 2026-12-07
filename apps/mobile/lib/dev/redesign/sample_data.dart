/// Invented sample data for the redesign prototypes. Nothing here is a real
/// person, booking, fee or document, and nothing calls an API.
class SampleData {
  SampleData._();

  /// What the sample QR code encodes. `.invalid` is a reserved domain that can
  /// never resolve, so a scan can never reach a real document.
  static const verifyUrl = 'https://qsps.invalid/verify/sample';

  static const holder = 'Juan Sample dela Cruz';
  static const documentNumber = 'ICV-SAMPLE-0000';

  static const services = <(String group, List<(String name, int fee)> items)>[
    ('Vaccination', [('Yellow fever', 700), ('Polio vaccine', 600), ('MMR (measles, mumps and rubella)', 650)]),
    ('International certification', [('Duplicate or re-issuance of an ICV', 300), ('International certificate for COVID-19', 400)]),
    ('Physical examination', [('PE for Filipino nationals', 500), ('PE for foreign nationals', 900), ('Seminars', 350)]),
  ];

  static const stations = <String>[
    'NAIA Terminal 3',
    'NAIA Terminal 1',
    'Port of Manila',
    'Mactan-Cebu International Airport',
    'Port of Cebu',
    'Davao International Airport',
  ];

  /// Time, spots left, capacity.
  static const slots = <(String time, int left, int cap)>[
    ('8:00 am', 0, 12), ('8:30 am', 2, 12), ('9:00 am', 5, 12), ('9:30 am', 6, 12),
    ('10:00 am', 4, 12), ('10:30 am', 0, 12), ('11:00 am', 7, 12), ('1:00 pm', 9, 12),
  ];

  static const days = <(String dow, int day)>[
    ('Mon', 14), ('Tue', 15), ('Wed', 16), ('Thu', 17), ('Fri', 18), ('Mon', 21), ('Tue', 22),
  ];

  static const questions = <String>[
    'Have you had a yellow fever vaccine before?',
    'Where are you travelling to?',
    'When do you travel?',
  ];

  static const destinations = <String>['Brazil', 'Colombia', 'Kenya', 'Nigeria', 'Peru', 'Uganda'];
}

enum TxnStatus { awaitingPayment, booked, completed }

class Txn {
  const Txn(this.ref, this.service, this.when, this.station, this.status, this.fee);
  final String ref, service, when, station;
  final TxnStatus status;
  final int fee;

  bool get active => status != TxnStatus.completed;
}

const sampleTxns = <Txn>[
  Txn('QSPS-004127', 'Yellow fever vaccination', 'Mon, 14 Dec, 9:30 am', 'NAIA Terminal 3', TxnStatus.awaitingPayment, 800),
  Txn('QSPS-004099', 'PE for Filipino nationals', 'Fri, 11 Dec, 10:00 am', 'Port of Manila', TxnStatus.booked, 600),
  Txn('QSPS-003988', 'PE for Filipino nationals', 'Wed, 2 Dec, 10:00 am', 'Port of Manila', TxnStatus.completed, 600),
  Txn('QSPS-003411', 'Duplicate of an ICV', 'Tue, 3 Nov, 2:00 pm', 'NAIA Terminal 3', TxnStatus.completed, 400),
];

class SampleDoc {
  const SampleDoc(this.id, this.title, this.note, this.number);
  final String id, title, note, number;
}

const sampleDocs = <SampleDoc>[
  SampleDoc('icv', 'International Certificate of Vaccination', 'Issued 2 Dec 2026', 'ICV-SAMPLE-0000'),
  SampleDoc('pe', 'Physical examination results', 'Issued 2 Dec 2026', 'PE-SAMPLE-0000'),
  SampleDoc('receipt', 'e-Receipt, QSPS-003988', 'Paid 1 Dec 2026', 'RCPT-SAMPLE-0000'),
];
