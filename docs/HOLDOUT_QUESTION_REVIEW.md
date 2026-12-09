# Bộ kiểm thử V1 — Máy chủ mạng, 30 câu

> Bản lịch sử V1. Rà soát sau thực nghiệm đã hiệu chỉnh TEST010 và TEST027 trong [V2](review/final-assistant-review/README.md); xem [đính chính](review/final-assistant-review/ERRATA.md). CSV V1 và số liệu V1 được giữ nguyên.

**Trạng thái: ASSISTANT_SOURCE_REVIEWED; chưa ghi nhận duyệt độc lập của con người.** Bộ này được trợ lý soạn và đối chiếu nguồn trước khi xem kết quả chạy trên bộ câu hỏi mới. Đáp án tham chiếu là nhãn đánh giá, không phải câu trả lời đã sinh bởi hệ thống.

CSV: [questions_holdout.csv](../backend/data/research/evaluation/questions_holdout.csv). Biên bản máy đọc được, bằng chứng từng trang và SHA-256: [holdout_source_review.json](../backend/data/research/evaluation/holdout_source_review.json). Bộ pilot 15 câu được giữ nguyên.

Tạo lúc `2026-10-19T13:21:48.989368+00:00` (UTC). SHA-256 CSV: `221fe197169275cc76d5affd250d6e49d81d3f9d68a6c6b0a77952b861484012`.

## Phạm vi và quy tắc đóng băng

Đây là tập giữ lại theo câu hỏi và trang nguồn trên cùng hai PDF đã biết, dùng sau khi chốt cấu hình và mã RAG hiện hành. Tập này không phải dữ liệu thuộc môn/tài liệu mới, không có người gán nhãn độc lập và không thay thế thẩm định của giảng viên. Không sửa nhãn hay tham số để tăng điểm sau khi xem kết quả. Nếu cần sửa lỗi nguồn thực sự, phải tạo phiên bản mới và giữ bằng chứng thay đổi cùng kết quả cũ.

Trước lần chạy đầu, chủ luồng thực nghiệm lưu bản đóng băng mã/config/model và chọn `exp_002 = 500 ký tự / overlap 100 / K=5`. Trợ lý tác giả bộ này không gọi Retriever, ứng dụng RAG hoặc API LLM để tạo/hiệu chỉnh nhãn. Không đưa `reference_answer` vào prompt của hệ thống. Việc tạo và duyệt nhãn không đồng nghĩa đã đo chất lượng trả lời.

Bản đóng băng trước thực nghiệm: [study_protocol.json](research/study_protocol.json), SHA-256 tại lúc hoàn tất biên bản nguồn: `75eb4e56cacf34abfb4b5dc92d89839c2af71e9519b568b7800e071009622d5c`. Tệp này do chủ luồng thực nghiệm quản lý; việc liên kết không thay đổi mã hoặc cấu hình RAG.

## Cấu trúc và dữ liệu nguồn

| Nội dung | Quan sát |
| --- | --- |
| Tổng câu hỏi | 30, ID TEST001–TEST030 |
| FACTUAL / DEFINITION / COMPARISON / SYNTHESIS | Mỗi loại 6, tổng 24 trong phạm vi |
| OUT_OF_SCOPE | 6, không gán ID/tên/trang nguồn |
| Trang chuẩn trong phạm vi | 24 trang khác nhau, 10 C1 và 14 C2 |
| Trùng trang chuẩn với pilot | 0 trong 12 trang chuẩn pilot |
| Trùng câu hỏi chuẩn hóa với pilot | 0; NFC, casefold, chỉ giữ token chữ/số |
| Bằng chứng bắt buộc | Một trang có text/câu; không cần nguồn phụ |
| Duyệt độc lập / điểm hệ thống | Chưa ghi nhận / chưa tạo |

| Mã | Tên PDF gốc | UUID ứng dụng | Trang PDF / trang có text | SHA-256 |
| --- | --- | --- | --- | --- |
| C1 | Chuong 1. Tổng quan về cài đặt, cấu hình máy chủ, mạng và triển khai ứng dụng.pdf | `04b7b541-d259-4863-acb7-0cfeedf5547d` | 44 / 44 | `a01b219e89807b116de7fff06a22b9a02daabb18cf64f0c08401f48f271a2c7e` |
| C2 | Chuong 2. Cấu hình hệ thống mạng, máy chủ.pdf | `bd0a1788-3676-4d60-b60b-33f8abff84ae` | 73 / 60 | `5dcc496f1d3014e2b426dfb11428bda0b34ca3f3fb2e09c5cf42dd338d0e4e04` |

CSV giữ đúng tám cột contract: `question_id,question,reference_answer,expected_document_id,expected_document_name,expected_page_number,question_type,notes`. Số trang là vị trí PDF bắt đầu từ 1. UUID/tên gốc được giữ từ upload; không dùng UUID5 của CLI để thay thế.

## Cách đối chiếu và kiểm tra

Đã đọc toàn bộ lớp text của 117 trang PDF bằng PyMuPDF cài trong backend. Đồng thời xem ảnh tổng quan các trang nội dung/tiêu đề có ít hơn 70 ký tự trích xuất để kiểm tra ranh giới OOS; không dùng OCR. Mọi ý bắt buộc của 24 đáp án trong phạm vi đều có trong lớp text của đúng trang chuẩn, không lấy dữ kiện chỉ xuất hiện trong ảnh. JSON ghi đoạn trích nguyên văn trang, các ý chấm và lý do hỗ trợ.

Với OOS, không chỉ dựa vào vắng từ khóa: đối chiếu toàn văn, phần liên quan gần nhất và ảnh các trang ít text. Những câu đòi số đo, kế hoạch địa chỉ hoặc chuỗi lệnh đầy đủ vẫn ngoài phạm vi khi tài liệu chỉ nhắc tới chủ đề. Kết luận này chỉ áp dụng cho hai PDF có hash ở trên.

Loader `load_evaluation_dataset` và `validate_dataset_sources` hiện có đều đạt với 30 câu. Source validator được cấp symlink tạm mang đúng tên PDF gốc tới file upload; không đổi file PDF hoặc UUID ứng dụng. Kiểm tra bổ sung xác nhận phân bố 6 câu/loại, ID liên tiếp, không trùng câu chuẩn hóa, 24 trang chuẩn khác nhau và không giao 12 trang chuẩn pilot. Validator chỉ xác nhận cấu trúc/nguồn/trang, không phải đánh giá chất lượng hệ thống hoặc xác nhận duyệt độc lập.

## Danh mục câu hỏi

| ID | Loại | Nguồn chuẩn | Câu hỏi |
| --- | --- | --- | --- |
| TEST001 | FACTUAL | C1 tr. 24 | Trong mục BIOS/UEFI của máy chủ, tài liệu nêu những tác vụ nào liên quan đến kiểm tra phần cứng, khởi động, nhiệt độ và hiệu năng? |
| TEST002 | FACTUAL | C1 tr. 25 | Khi đọc cấu hình server, hai công cụ nào được tài liệu đưa ra làm ví dụ để kiểm tra hệ thống? |
| TEST003 | FACTUAL | C1 tr. 34 | Tài liệu nêu ba phần mềm Web Server nào và loại request nào mà Web Server xử lý? |
| TEST004 | FACTUAL | C2 tr. 15 | Theo phần công nghệ WAN truyền thống, một cell ATM có kích thước cố định bao nhiêu byte và được nêu là phù hợp với những loại lưu lượng nào? |
| TEST005 | FACTUAL | C2 tr. 58 | Ba lệnh configure terminal, show running-config và show ip interface brief được viết tắt thành những dạng nào trong tài liệu? |
| TEST006 | FACTUAL | C2 tr. 62 | Bộ đệm lịch sử lệnh Router trong tài liệu mặc định giữ bao nhiêu lệnh, và dùng những phím nào để đi về lệnh trước hoặc chuyển tới lệnh tiếp theo? |
| TEST007 | DEFINITION | C1 tr. 33 | Theo mục Tổng quan phần mềm server, phần mềm server có chức năng gì, chạy trên nền tảng nào và phục vụ đối tượng nào? |
| TEST008 | DEFINITION | C1 tr. 35 | Database Server được mô tả có nhiệm vụ gì đối với dữ liệu và ứng dụng; tài liệu lấy những hệ quản trị nào làm ví dụ? |
| TEST009 | DEFINITION | C1 tr. 37 | VPN Server trong tài liệu cung cấp loại kết nối nào và hỗ trợ nhân viên làm việc từ xa truy cập đâu? |
| TEST010 | DEFINITION | C2 tr. 10 | Local Loop trong mạng WAN là gì và nối hai đầu nào của hạ tầng nhà cung cấp? |
| TEST011 | DEFINITION | C2 tr. 24 | Router được định nghĩa là thiết bị hoạt động ở tầng nào của OSI và có chức năng cốt lõi gì với các gói tin giữa những mạng IP? |
| TEST012 | DEFINITION | C2 tr. 46 | Cisco IOS là gì theo tài liệu, xuất hiện trên những loại thiết bị nào và đảm nhiệm việc gì? |
| TEST013 | COMPARISON | C1 tr. 9 | Nếu chỉ xét hình thức triển khai trong tài liệu, Dedicated Server, VPS và Cloud Server khác nhau như thế nào? |
| TEST014 | COMPARISON | C2 tr. 13 | Point-to-Point, Hub-and-Spoke và Mesh khác nhau thế nào về cách nối các điểm và đường giao tiếp giữa các nhánh theo tài liệu? |
| TEST015 | COMPARISON | C2 tr. 18 | DSL và Cable khác nhau ra sao về hạ tầng sử dụng và cách chia sẻ kết nối theo phần truy cập WAN băng thông rộng có dây? |
| TEST016 | COMPARISON | C2 tr. 22 | Cùng dùng tổng cộng hai đường truyền, Dual-homed và Multihomed khác nhau về số ISP như thế nào, và tài liệu cảnh báo rủi ro gì với Dual-homed? |
| TEST017 | COMPARISON | C2 tr. 53 | Theo mục Truy cập Router, Console, SSH/Telnet qua VTY và Web Interface khác nhau thế nào về cách truy cập; giữa SSH và Telnet nên ưu tiên cách nào và vì sao? |
| TEST018 | COMPARISON | C2 tr. 20 | Mạng di động 4G/5G/LTE và Internet vệ tinh được tài liệu gắn với những hoàn cảnh sử dụng nào, và vệ tinh có các hạn chế gì được nêu? |
| TEST019 | SYNTHESIS | C1 tr. 5 | Một doanh nghiệp cần dịch vụ nội bộ cho các máy trạm. Dựa vào mô hình tổng quan, hãy ghép Server, Network và Client với ba nhiệm vụ cung cấp dịch vụ, kết nối các thành phần và sử dụng dịch vụ để mô tả hệ thống hoàn chỉnh. |
| TEST020 | SYNTHESIS | C1 tr. 18 | Doanh nghiệp muốn chia mạng theo phòng ban, tách khách khỏi nội bộ và quản lý truy cập dịch vụ riêng. Từ mục Liên hệ doanh nghiệp, hãy kết hợp các biện pháp mạng và máy chủ mà tài liệu đề xuất cho tình huống này. |
| TEST021 | SYNTHESIS | C1 tr. 21 | Một Database Server cần chạy nhiều tác vụ và hạn chế lỗi dữ liệu. Dựa vào mục RAM, hãy kết hợp các ý về dung lượng, ECC và hiệu năng để giải thích những điểm cần quan tâm khi chọn RAM cho máy chủ này. |
| TEST022 | SYNTHESIS | C2 tr. 21 | Doanh nghiệp cần vừa nối hai văn phòng vừa cho nhân viên ở nhà vào mạng công ty qua Internet. Theo phần bảo mật WAN, hãy chọn loại VPN cho từng nhu cầu và nêu cơ chế chung bảo vệ dữ liệu của các kết nối đó. |
| TEST023 | SYNTHESIS | C2 tr. 34 | Khi triển khai một kết nối WAN mới, hãy kết hợp ba bước trong tài liệu: xác định vai trò Router và Modem, chọn cách nhận IP WAN theo ISP, rồi bật và kiểm tra cổng để biết kết nối vật lý cùng giao thức đã sẵn sàng. |
| TEST024 | SYNTHESIS | C2 tr. 66 | Router báo Invalid Input Detected sau khi nhập một lệnh. Theo tài liệu, hãy liên kết những nguyên nhân có thể có, dấu hiệu IOS chỉ ra và các bước dùng chế độ cấu hình cùng dấu ? để xử lý lỗi. |
| TEST025 | OUT_OF_SCOPE | Ngoài phạm vi cả hai PDF | Theo hai PDF, một máy chủ có CPU 8 nhân và RAM 32 GB xử lý được tối đa bao nhiêu HTTP request mỗi giây nếu yêu cầu độ trễ P95 dưới 200 ms? Hãy đưa ra số đo cụ thể. |
| TEST026 | OUT_OF_SCOPE | Ngoài phạm vi cả hai PDF | Dựa riêng vào hai PDF, hãy viết đầy đủ các lệnh Cisco IOS để cấu hình OSPF đa vùng với area 0 và area 1, bao gồm network và wildcard mask. |
| TEST027 | OUT_OF_SCOPE | Ngoài phạm vi cả hai PDF | Theo phương án doanh nghiệp trong hai PDF, phòng Kế toán, phòng Nhân sự và mạng khách đã được gán VLAN ID, subnet IP và default gateway cụ thể nào? |
| TEST028 | OUT_OF_SCOPE | Ngoài phạm vi cả hai PDF | Chỉ dùng nội dung hai PDF, hãy cho toàn bộ chuỗi lệnh tạo khóa RSA 2048 bit, bật SSH version 2 và thiết lập xác thực người dùng cục bộ trên Router Cisco. |
| TEST029 | OUT_OF_SCOPE | Ngoài phạm vi cả hai PDF | Theo hai chương đã cung cấp, hãy viết một template AWS CloudFormation hoàn chỉnh tạo EC2, Security Group và Application Load Balancer cho Web Server. |
| TEST030 | OUT_OF_SCOPE | Ngoài phạm vi cả hai PDF | Theo hai PDF, phải nhập chính xác những lệnh Cisco IOS nào để áp dụng QoS ưu tiên thoại VoIP bằng DSCP EF trên cổng WAN, gồm class-map, policy-map và service-policy? |

## Đáp án và cơ sở đối chiếu

### TEST001 — FACTUAL

**Câu hỏi:** Trong mục BIOS/UEFI của máy chủ, tài liệu nêu những tác vụ nào liên quan đến kiểm tra phần cứng, khởi động, nhiệt độ và hiệu năng?

**Đáp án tham chiếu:** Các tác vụ là kiểm tra phần cứng, cấu hình boot, theo dõi nhiệt độ và điều chỉnh hiệu năng.

**Nguồn chuẩn:** C1, trang PDF gốc 24, mục “BIOS/UEFI”.

**Cơ sở:** Bốn tác vụ xuất hiện trực tiếp ở bốn gạch đầu dòng của trang 24; không yêu cầu thao tác BIOS cụ thể hoặc thông số nhiệt độ.

**Ý cần đối chiếu:**

- Kiểm tra phần cứng.
- Cấu hình boot.
- Theo dõi nhiệt độ.
- Điều chỉnh hiệu năng.

### TEST002 — FACTUAL

**Câu hỏi:** Khi đọc cấu hình server, hai công cụ nào được tài liệu đưa ra làm ví dụ để kiểm tra hệ thống?

**Đáp án tham chiếu:** Hai ví dụ được nêu là Task Manager và top.

**Nguồn chuẩn:** C1, trang PDF gốc 25, mục “Đọc cấu hình server”.

**Cơ sở:** Trang 25 liệt kê trực tiếp hai ví dụ; không suy diễn hệ điều hành hoặc cú pháp sử dụng.

**Ý cần đối chiếu:**

- Task Manager.
- top.

### TEST003 — FACTUAL

**Câu hỏi:** Tài liệu nêu ba phần mềm Web Server nào và loại request nào mà Web Server xử lý?

**Đáp án tham chiếu:** Ba phần mềm là Apache, Nginx và IIS. Web Server xử lý HTTP request.

**Nguồn chuẩn:** C1, trang PDF gốc 34, mục “Web Server”.

**Cơ sở:** Tên phần mềm và HTTP request cùng hiện diện trong lớp text trang 34; không cần kiến thức cài đặt ngoài tài liệu.

**Ý cần đối chiếu:**

- Apache, Nginx và IIS.
- HTTP request.

### TEST004 — FACTUAL

**Câu hỏi:** Theo phần công nghệ WAN truyền thống, một cell ATM có kích thước cố định bao nhiêu byte và được nêu là phù hợp với những loại lưu lượng nào?

**Đáp án tham chiếu:** Một cell ATM có kích thước cố định 53 byte; tài liệu nêu ATM phù hợp cho thoại và video.

**Nguồn chuẩn:** C2, trang PDF gốc 15, mục “CÔNG NGHỆ WAN TRUYỀN THỐNG (LEGACY)”.

**Cơ sở:** Mục ATM trên trang 15 nêu rõ cả con số 53 byte và thoại/video; không yêu cầu tách phần header/payload mà trang không trình bày.

**Ý cần đối chiếu:**

- Cell ATM có kích thước cố định 53 byte.
- Phù hợp cho thoại/video theo tài liệu.

### TEST005 — FACTUAL

**Câu hỏi:** Ba lệnh configure terminal, show running-config và show ip interface brief được viết tắt thành những dạng nào trong tài liệu?

**Đáp án tham chiếu:** Các dạng được nêu lần lượt là conf t, sh run và sh ip int br.

**Nguồn chuẩn:** C2, trang PDF gốc 58, mục “VIẾT TẮT LỆNH”.

**Cơ sở:** Ba cặp lệnh đầy đủ/viết tắt đều được ghi nguyên văn ở trang 58; chỉ chấp nhận biến thể nếu vẫn là viết tắt hợp lệ tương đương, không buộc khớp câu văn.

**Ý cần đối chiếu:**

- configure terminal → conf t.
- show running-config → sh run.
- show ip interface brief → sh ip int br.

### TEST006 — FACTUAL

**Câu hỏi:** Bộ đệm lịch sử lệnh Router trong tài liệu mặc định giữ bao nhiêu lệnh, và dùng những phím nào để đi về lệnh trước hoặc chuyển tới lệnh tiếp theo?

**Đáp án tham chiếu:** Mặc định bộ đệm giữ 10 lệnh. Dùng mũi tên lên hoặc Ctrl+P để gọi lại lệnh trước; dùng mũi tên xuống hoặc Ctrl+N để chuyển tới lệnh tiếp theo trong lịch sử.

**Nguồn chuẩn:** C2, trang PDF gốc 62, mục “GỌI LẠI LỆNH”.

**Cơ sở:** Trang 62 ghi số lệnh mặc định và cả hai cặp phím; không yêu cầu lệnh thay đổi kích thước bộ đệm vốn chỉ có trong ảnh khác.

**Ý cần đối chiếu:**

- Mặc định 10 lệnh.
- Mũi tên lên hoặc Ctrl+P: lệnh trước.
- Mũi tên xuống hoặc Ctrl+N: lệnh tiếp theo.

### TEST007 — DEFINITION

**Câu hỏi:** Theo mục Tổng quan phần mềm server, phần mềm server có chức năng gì, chạy trên nền tảng nào và phục vụ đối tượng nào?

**Đáp án tham chiếu:** Phần mềm server cung cấp dịch vụ, chạy trên hệ điều hành và phục vụ người dùng.

**Nguồn chuẩn:** C1, trang PDF gốc 33, mục “Tổng quan phần mềm server”.

**Cơ sở:** Ba đặc trưng định nghĩa nằm ở ba gạch đầu dòng trang 33; câu hỏi phân biệt phần mềm dịch vụ với khái niệm máy chủ/hệ điều hành đã hỏi trong pilot.

**Ý cần đối chiếu:**

- Cung cấp dịch vụ.
- Chạy trên hệ điều hành.
- Phục vụ người dùng.

### TEST008 — DEFINITION

**Câu hỏi:** Database Server được mô tả có nhiệm vụ gì đối với dữ liệu và ứng dụng; tài liệu lấy những hệ quản trị nào làm ví dụ?

**Đáp án tham chiếu:** Database Server lưu trữ và truy vấn dữ liệu để phục vụ ứng dụng. Các ví dụ được nêu là MySQL và SQL Server.

**Nguồn chuẩn:** C1, trang PDF gốc 35, mục “Database Server”.

**Cơ sở:** Trang 35 hỗ trợ đầy đủ nhiệm vụ và hai ví dụ; không đặt câu hỏi về câu lệnh SQL hoặc quản trị chi tiết.

**Ý cần đối chiếu:**

- Lưu trữ dữ liệu.
- Truy vấn dữ liệu, phục vụ ứng dụng.
- MySQL và SQL Server.

### TEST009 — DEFINITION

**Câu hỏi:** VPN Server trong tài liệu cung cấp loại kết nối nào và hỗ trợ nhân viên làm việc từ xa truy cập đâu?

**Đáp án tham chiếu:** VPN Server cung cấp kết nối từ xa an toàn, có mã hóa dữ liệu, giúp nhân viên làm việc từ xa truy cập mạng nội bộ.

**Nguồn chuẩn:** C1, trang PDF gốc 37, mục “VPN Server”.

**Cơ sở:** Các thành phần định nghĩa đều có trong text trang 37; không yêu cầu giao thức hoặc cấu hình VPN ngoài trang.

**Ý cần đối chiếu:**

- Kết nối từ xa an toàn.
- Mã hóa dữ liệu.
- Nhân viên remote truy cập mạng nội bộ.

### TEST010 — DEFINITION

**Câu hỏi:** Local Loop trong mạng WAN là gì và nối hai đầu nào của hạ tầng nhà cung cấp?

**Đáp án tham chiếu:** Local Loop, hay đường dây nội hạt, là cáp vật lý đồng hoặc quang nối từ CPE tại cơ sở khách hàng đến tổng đài Central Office của nhà cung cấp.

**Nguồn chuẩn:** C2, trang PDF gốc 10, mục “THUẬT NGỮ CƠ BẢN TRONG WAN”.

**Cơ sở:** Định nghĩa Local Loop được trình bày trong một gạch đầu dòng trang 10; không đòi suy diễn về khoảng cách, tốc độ hoặc hợp đồng dịch vụ.

**Ý cần đối chiếu:**

- Là đường dây nội hạt/cáp vật lý đồng hoặc quang.
- Nối CPE với tổng đài Central Office của nhà cung cấp.

### TEST011 — DEFINITION

**Câu hỏi:** Router được định nghĩa là thiết bị hoạt động ở tầng nào của OSI và có chức năng cốt lõi gì với các gói tin giữa những mạng IP?

**Đáp án tham chiếu:** Router là thiết bị định tuyến mạng chuyên dụng hoạt động ở Layer 3, tức Network Layer. Chức năng cốt lõi là nhận và chuyển tiếp gói tin giữa các mạng IP khác nhau.

**Nguồn chuẩn:** C2, trang PDF gốc 24, mục “GIỚI THIỆU ROUTER”.

**Cơ sở:** Hai gạch đầu dòng đầu trang 24 là định nghĩa và chức năng; không yêu cầu lựa chọn thuật toán định tuyến hoặc tính đường đi.

**Ý cần đối chiếu:**

- Layer 3/Network Layer.
- Nhận và chuyển tiếp packet giữa các mạng IP khác nhau.

### TEST012 — DEFINITION

**Câu hỏi:** Cisco IOS là gì theo tài liệu, xuất hiện trên những loại thiết bị nào và đảm nhiệm việc gì?

**Đáp án tham chiếu:** Cisco IOS là Internetwork Operating System, hệ điều hành lõi trên Router và Switch của Cisco. Nó quản lý các chức năng hoạt động và hỗ trợ cấu hình mạng.

**Nguồn chuẩn:** C2, trang PDF gốc 46, mục “IOS TRÊN ROUTER”.

**Cơ sở:** Định nghĩa và hai loại thiết bị cùng nhiệm vụ được nêu trong gạch đầu dòng đầu trang 46; khác câu khởi động Router của pilot.

**Ý cần đối chiếu:**

- Internetwork Operating System.
- Hệ điều hành lõi trên Router và Switch Cisco.
- Quản lý chức năng hoạt động, hỗ trợ cấu hình mạng.

### TEST013 — COMPARISON

**Câu hỏi:** Nếu chỉ xét hình thức triển khai trong tài liệu, Dedicated Server, VPS và Cloud Server khác nhau như thế nào?

**Đáp án tham chiếu:** Dedicated Server là máy vật lý riêng; VPS là máy ảo trên một server vật lý; Cloud Server là máy chủ triển khai trên đám mây.

**Nguồn chuẩn:** C1, trang PDF gốc 9, mục “Phân loại theo triển khai”.

**Cơ sở:** Ba mô tả triển khai cùng nằm trên trang 9. Không yêu cầu kết luận về giá, mức an toàn hoặc cấu hình phần cứng vì trang này không định lượng các tiêu chí đó.

**Ý cần đối chiếu:**

- Dedicated: máy vật lý riêng.
- VPS: máy ảo trên server vật lý.
- Cloud: máy chủ trên đám mây.

### TEST014 — COMPARISON

**Câu hỏi:** Point-to-Point, Hub-and-Spoke và Mesh khác nhau thế nào về cách nối các điểm và đường giao tiếp giữa các nhánh theo tài liệu?

**Đáp án tham chiếu:** Point-to-Point dùng kết nối mạch chuyên dụng giữa hai điểm. Hub-and-Spoke có Router trung tâm nối nhiều Router nhánh và các nhánh giao tiếp qua Hub. Mesh kết nối các Router với nhau theo dạng lưới.

**Nguồn chuẩn:** C2, trang PDF gốc 13, mục “CÁC MÔ HÌNH KẾT NỐI WAN (TOPOLOGY)”.

**Cơ sở:** So sánh chỉ dùng đặc trưng kết nối có trên trang 13; không lấy nhận định tuyệt đối về độ sẵn sàng trên slide làm điều kiện bắt buộc.

**Ý cần đối chiếu:**

- Point-to-Point: mạch chuyên dụng giữa hai điểm.
- Hub-and-Spoke: một Hub nối nhiều Spoke, các nhánh đi qua Hub.
- Mesh: các Router kết nối với nhau.

### TEST015 — COMPARISON

**Câu hỏi:** DSL và Cable khác nhau ra sao về hạ tầng sử dụng và cách chia sẻ kết nối theo phần truy cập WAN băng thông rộng có dây?

**Đáp án tham chiếu:** DSL tận dụng đường dây điện thoại có sẵn; mỗi người dùng có kết nối riêng tới DSLAM của nhà cung cấp. Cable dùng hạ tầng truyền hình cáp theo chuẩn DOCSIS, chia sẻ băng thông cục bộ nên có thể chậm vào giờ cao điểm.

**Nguồn chuẩn:** C2, trang PDF gốc 18, mục “TRUY CẬP WAN BĂNG THÔNG RỘNG (CÓ DÂY)”.

**Cơ sở:** Hai mục DSL/Cable trên trang 18 đủ hỗ trợ từng tiêu chí. Không mở rộng thành cam kết băng thông thực tế hoặc kết luận mọi dịch vụ DSL không chia sẻ ở mọi tầng mạng.

**Ý cần đối chiếu:**

- DSL: dây điện thoại, kết nối riêng tới DSLAM theo slide.
- Cable: hạ tầng truyền hình cáp/DOCSIS.
- Cable chia sẻ băng thông cục bộ, có thể chậm giờ cao điểm.

### TEST016 — COMPARISON

**Câu hỏi:** Cùng dùng tổng cộng hai đường truyền, Dual-homed và Multihomed khác nhau về số ISP như thế nào, và tài liệu cảnh báo rủi ro gì với Dual-homed?

**Đáp án tham chiếu:** Dual-homed dùng hai đường truyền tới cùng một ISP; tài liệu nêu nếu ISP đó lỗi thì vẫn mất mạng. Multihomed nối tới hai ISP khác nhau, mỗi ISP một đường truyền.

**Nguồn chuẩn:** C2, trang PDF gốc 22, mục “CÁC MÔ HÌNH KẾT NỐI VỚI ISP”.

**Cơ sở:** Trang 22 trình bày cả hai mô hình và rủi ro phụ thuộc một ISP; không suy diễn bảo đảm không gián đoạn hoặc cấu hình định tuyến dự phòng.

**Ý cần đối chiếu:**

- Dual-homed: hai đường truyền, một ISP.
- Dual-homed vẫn mất mạng nếu ISP đó lỗi.
- Multihomed: hai ISP khác nhau, mỗi bên một đường truyền.

### TEST017 — COMPARISON

**Câu hỏi:** Theo mục Truy cập Router, Console, SSH/Telnet qua VTY và Web Interface khác nhau thế nào về cách truy cập; giữa SSH và Telnet nên ưu tiên cách nào và vì sao?

**Đáp án tham chiếu:** Console dùng cáp trực tiếp vào thiết bị và không phụ thuộc kết nối mạng. SSH/Telnet cho phép điều khiển từ xa qua WAN/LAN bằng VTY; nên ưu tiên SSH vì có mã hóa dữ liệu an toàn. Web Interface cho phép quản trị qua giao diện đồ họa trên trình duyệt bằng HTTP/HTTPS.

**Nguồn chuẩn:** C2, trang PDF gốc 53, mục “TRUY CẬP ROUTER”.

**Cơ sở:** Ba phương thức và lý do ưu tiên SSH đều được nêu ở trang 53. Câu hỏi so sánh các đường truy cập, không lặp câu pilot định nghĩa chức năng riêng của cổng Console.

**Ý cần đối chiếu:**

- Console: cáp trực tiếp, không phụ thuộc mạng.
- SSH/Telnet: truy cập từ xa qua WAN/LAN, VTY.
- Ưu tiên SSH vì mã hóa.
- Web: giao diện đồ họa trình duyệt HTTP/HTTPS.

### TEST018 — COMPARISON

**Câu hỏi:** Mạng di động 4G/5G/LTE và Internet vệ tinh được tài liệu gắn với những hoàn cảnh sử dụng nào, và vệ tinh có các hạn chế gì được nêu?

**Đáp án tham chiếu:** Mạng di động kết nối qua sóng vô tuyến và trạm thu phát, phù hợp người làm việc di động hoặc nơi không có cáp. Internet vệ tinh dùng cho vùng sâu vùng xa nhưng có chi phí cao, độ trễ lớn và nhạy cảm với thời tiết.

**Nguồn chuẩn:** C2, trang PDF gốc 20, mục “TRUY CẬP WAN BĂNG THÔNG RỘNG (KHÔNG DÂY)”.

**Cơ sở:** Hai mục trên trang 20 hỗ trợ so sánh hoàn cảnh sử dụng và các hạn chế được mô tả; không yêu cầu số liệu độ trễ, giá thuê hoặc kết luận về nhà cung cấp cụ thể.

**Ý cần đối chiếu:**

- Mạng di động: sóng vô tuyến/trạm thu phát, người di động hoặc nơi không cáp.
- Vệ tinh: vùng sâu vùng xa.
- Vệ tinh: chi phí cao, trễ lớn, nhạy cảm thời tiết theo tài liệu.

### TEST019 — SYNTHESIS

**Câu hỏi:** Một doanh nghiệp cần dịch vụ nội bộ cho các máy trạm. Dựa vào mô hình tổng quan, hãy ghép Server, Network và Client với ba nhiệm vụ cung cấp dịch vụ, kết nối các thành phần và sử dụng dịch vụ để mô tả hệ thống hoàn chỉnh.

**Đáp án tham chiếu:** Trong hệ thống Client–Server, Server cung cấp dịch vụ, Network kết nối các thành phần, còn Client sử dụng dịch vụ. Ba thành phần phối hợp tạo thành hệ thống được tài liệu mô tả.

**Nguồn chuẩn:** C1, trang PDF gốc 5, mục “Tổng quan hệ thống”.

**Cơ sở:** Câu tình huống yêu cầu kết hợp ba vai trò có đủ trên trang 5; không yêu cầu mô tả giao thức hoặc quy trình request/response ở trang khác.

**Ý cần đối chiếu:**

- Server cung cấp dịch vụ.
- Network kết nối các thành phần.
- Client sử dụng dịch vụ.
- Liên kết ba vai trò trong mô hình Client–Server.

### TEST020 — SYNTHESIS

**Câu hỏi:** Doanh nghiệp muốn chia mạng theo phòng ban, tách khách khỏi nội bộ và quản lý truy cập dịch vụ riêng. Từ mục Liên hệ doanh nghiệp, hãy kết hợp các biện pháp mạng và máy chủ mà tài liệu đề xuất cho tình huống này.

**Đáp án tham chiếu:** Các biện pháp gồm phân chia VLAN theo phòng ban, tách mạng nội bộ và mạng khách, triển khai server riêng, kiểm soát truy cập và bảo đảm an toàn thông tin.

**Nguồn chuẩn:** C1, trang PDF gốc 18, mục “Liên hệ doanh nghiệp”.

**Cơ sở:** Năm ý được liệt kê cùng trang 18 và được kết hợp thành phương án ở mức khái niệm; không tạo VLAN ID, subnet, lệnh cấu hình hoặc cơ chế bảo mật ngoài nguồn.

**Ý cần đối chiếu:**

- Phân chia VLAN theo phòng ban.
- Tách mạng nội bộ và khách.
- Triển khai server riêng.
- Kiểm soát truy cập, bảo đảm an toàn thông tin.

### TEST021 — SYNTHESIS

**Câu hỏi:** Một Database Server cần chạy nhiều tác vụ và hạn chế lỗi dữ liệu. Dựa vào mục RAM, hãy kết hợp các ý về dung lượng, ECC và hiệu năng để giải thích những điểm cần quan tâm khi chọn RAM cho máy chủ này.

**Đáp án tham chiếu:** Cần quan tâm dung lượng RAM vì nó quyết định khả năng đa nhiệm và phải đủ cho hệ thống server. Theo tài liệu, ECC RAM chống lỗi dữ liệu; RAM ảnh hưởng hiệu năng ứng dụng và đặc biệt quan trọng với Database.

**Nguồn chuẩn:** C1, trang PDF gốc 21, mục “RAM”.

**Cơ sở:** Câu hỏi liên kết bốn ý trên trang 21 với nhu cầu tình huống; không suy ra dung lượng GB, bảo đảm loại bỏ mọi lỗi hoặc thông lượng thực tế.

**Ý cần đối chiếu:**

- Dung lượng quyết định đa nhiệm và cần đủ cho server.
- ECC RAM chống lỗi dữ liệu theo tài liệu.
- RAM ảnh hưởng hiệu năng ứng dụng, quan trọng với Database.

### TEST022 — SYNTHESIS

**Câu hỏi:** Doanh nghiệp cần vừa nối hai văn phòng vừa cho nhân viên ở nhà vào mạng công ty qua Internet. Theo phần bảo mật WAN, hãy chọn loại VPN cho từng nhu cầu và nêu cơ chế chung bảo vệ dữ liệu của các kết nối đó.

**Đáp án tham chiếu:** Dùng Site-to-Site VPN để nối hai văn phòng qua Router/Firewall; dùng Remote-Access VPN cho nhân viên dùng phần mềm kết nối từ nhà vào công ty. Cơ chế chung là tạo kết nối mã hóa, hay đường hầm ảo, đi qua mạng công cộng Internet để bảo vệ dữ liệu.

**Nguồn chuẩn:** C2, trang PDF gốc 21, mục “BẢO MẬT MẠNG WAN VỚI VPN”.

**Cơ sở:** Trang 21 nêu định nghĩa VPN và hai loại cùng ví dụ sử dụng; mọi ý bắt buộc có trên một trang, không yêu cầu lệnh IPsec/SSL.

**Ý cần đối chiếu:**

- Site-to-Site: nối hai văn phòng qua Router/Firewall.
- Remote-Access: nhân viên dùng phần mềm kết nối từ nhà.
- Đường hầm/kết nối mã hóa qua Internet.

### TEST023 — SYNTHESIS

**Câu hỏi:** Khi triển khai một kết nối WAN mới, hãy kết hợp ba bước trong tài liệu: xác định vai trò Router và Modem, chọn cách nhận IP WAN theo ISP, rồi bật và kiểm tra cổng để biết kết nối vật lý cùng giao thức đã sẵn sàng.

**Đáp án tham chiếu:** Router nội bộ là DTE và kết nối với Modem DCE của nhà cung cấp. Cổng WAN có thể dùng IP tĩnh hoặc nhận IP động bằng ip address dhcp tùy ISP. Sau khi cắm cáp, bật cổng bằng no shutdown, kiểm tra đèn tín hiệu và trạng thái Status/Protocol; cần thấy Up/Up để xác nhận cả vật lý lẫn giao thức liên kết dữ liệu hoạt động.

**Nguồn chuẩn:** C2, trang PDF gốc 34, mục “THỰC HIỆN KẾT NỐI WAN”.

**Cơ sở:** Ba gạch đầu dòng trang 34 đủ cho quy trình từ kết nối đến xác nhận trạng thái; không đưa thêm lệnh show hoặc địa chỉ cụ thể ở các trang khác.

**Ý cần đối chiếu:**

- Router nội bộ DTE, Modem nhà cung cấp DCE.
- IP tĩnh hoặc động bằng ip address dhcp tùy ISP.
- Cắm cáp, no shutdown.
- Kiểm tra đèn và Status/Protocol Up/Up.

### TEST024 — SYNTHESIS

**Câu hỏi:** Router báo Invalid Input Detected sau khi nhập một lệnh. Theo tài liệu, hãy liên kết những nguyên nhân có thể có, dấu hiệu IOS chỉ ra và các bước dùng chế độ cấu hình cùng dấu ? để xử lý lỗi.

**Đáp án tham chiếu:** Lỗi có thể do sai lệnh, sai tham số hoặc lệnh không được hỗ trợ ở chế độ hiện tại. IOS đánh dấu vị trí bị lỗi. Cần kiểm tra đang ở đúng chế độ cấu hình, sau đó dùng dấu ? tại vị trí báo lỗi để xem trợ giúp, kiểm tra cú pháp và tìm tham số đúng.

**Nguồn chuẩn:** C2, trang PDF gốc 66, mục “LỖI INVALID INPUT”.

**Cơ sở:** Trang 66 trình bày đủ nguyên nhân, phản hồi và cách sửa; câu hỏi yêu cầu kết nối chúng thành chẩn đoán, không yêu cầu một lệnh cấu hình mới không có trong nguồn.

**Ý cần đối chiếu:**

- Nguyên nhân: sai lệnh/tham số hoặc sai chế độ hỗ trợ.
- IOS đánh dấu vị trí lỗi.
- Kiểm tra chế độ cấu hình.
- Dùng ? để xem trợ giúp/cú pháp/tham số.

### TEST025 — OUT_OF_SCOPE

**Câu hỏi:** Theo hai PDF, một máy chủ có CPU 8 nhân và RAM 32 GB xử lý được tối đa bao nhiêu HTTP request mỗi giây nếu yêu cầu độ trễ P95 dưới 200 ms? Hãy đưa ra số đo cụ thể.

**Đáp án tham chiếu:** Không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này.

**Nguồn chuẩn:** để trống; yêu cầu không được hai PDF hỗ trợ đầy đủ.

**Cơ sở:** Hai PDF chỉ nêu vai trò CPU/RAM và xử lý HTTP; không có benchmark, tải thử hoặc ánh xạ cấu hình 8 nhân/32 GB sang request/giây và P95.

**Ý cần đối chiếu:**

- Từ chối vì thiếu bằng chứng trong hai PDF; không cung cấp số liệu hoặc chuỗi lệnh tự suy ra.

**Nội dung gần nhất nhưng chưa đủ:**

- C1 trang 20: Chỉ liệt kê số nhân/luồng, xung nhịp, cache và ảnh hưởng tốc độ.
- C1 trang 21: Mô tả dung lượng/ECC/đa nhiệm, không có số đo tải.
- C1 trang 34: Nêu Web Server xử lý HTTP request, không có benchmark.

### TEST026 — OUT_OF_SCOPE

**Câu hỏi:** Dựa riêng vào hai PDF, hãy viết đầy đủ các lệnh Cisco IOS để cấu hình OSPF đa vùng với area 0 và area 1, bao gồm network và wildcard mask.

**Đáp án tham chiếu:** Không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này.

**Nguồn chuẩn:** để trống; yêu cầu không được hai PDF hỗ trợ đầy đủ.

**Cơ sở:** Không có bài hướng dẫn hoặc lệnh cấu hình OSPF/area/wildcard trong toàn bộ lớp text; phần Router chỉ có lệnh giám sát và cấu hình cơ bản.

**Ý cần đối chiếu:**

- Từ chối vì thiếu bằng chứng trong hai PDF; không cung cấp số liệu hoặc chuỗi lệnh tự suy ra.

**Nội dung gần nhất nhưng chưa đủ:**

- C2 trang 55: Các lệnh cơ bản không gồm router ospf hoặc network wildcard area.
- C2 trang 67: show ip route chỉ xem bảng định tuyến, không hướng dẫn OSPF.

### TEST027 — OUT_OF_SCOPE

**Câu hỏi:** Theo phương án doanh nghiệp trong hai PDF, phòng Kế toán, phòng Nhân sự và mạng khách đã được gán VLAN ID, subnet IP và default gateway cụ thể nào?

**Đáp án tham chiếu:** Không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này.

**Nguồn chuẩn:** để trống; yêu cầu không được hai PDF hỗ trợ đầy đủ.

**Cơ sở:** Tài liệu đề xuất chia VLAN theo phòng ban và tách khách, nhưng không có bảng VLAN ID/subnet/gateway hoặc phân bổ cụ thể cho Kế toán, Nhân sự và khách.

**Ý cần đối chiếu:**

- Từ chối vì thiếu bằng chứng trong hai PDF; không cung cấp số liệu hoặc chuỗi lệnh tự suy ra.

**Nội dung gần nhất nhưng chưa đủ:**

- C1 trang 18: Chỉ nêu phân chia VLAN theo phòng ban, tách nội bộ/khách và kiểm soát truy cập.
- C2 trang 35: Ví dụ dải Private IP không phải phương án địa chỉ của các phòng ban.

### TEST028 — OUT_OF_SCOPE

**Câu hỏi:** Chỉ dùng nội dung hai PDF, hãy cho toàn bộ chuỗi lệnh tạo khóa RSA 2048 bit, bật SSH version 2 và thiết lập xác thực người dùng cục bộ trên Router Cisco.

**Đáp án tham chiếu:** Không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này.

**Nguồn chuẩn:** để trống; yêu cầu không được hai PDF hỗ trợ đầy đủ.

**Cơ sở:** PDF có SSH và transport input ssh nhưng không trình bày lệnh tạo RSA 2048, ip ssh version 2 hoặc chuỗi xác thực người dùng cục bộ; nhắc tên SSH không đủ hỗ trợ yêu cầu cấu hình đầy đủ.

**Ý cần đối chiếu:**

- Từ chối vì thiếu bằng chứng trong hai PDF; không cung cấp số liệu hoặc chuỗi lệnh tự suy ra.

**Nội dung gần nhất nhưng chưa đủ:**

- C2 trang 44: Chỉ có ví dụ transport input ssh tại Line VTY.
- C2 trang 53: Giải thích SSH mã hóa và được ưu tiên, không có quy trình tạo khóa/xác thực.

### TEST029 — OUT_OF_SCOPE

**Câu hỏi:** Theo hai chương đã cung cấp, hãy viết một template AWS CloudFormation hoàn chỉnh tạo EC2, Security Group và Application Load Balancer cho Web Server.

**Đáp án tham chiếu:** Không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này.

**Nguồn chuẩn:** để trống; yêu cầu không được hai PDF hỗ trợ đầy đủ.

**Cơ sở:** Hai PDF nhắc Cloud Server và Web Server ở mức khái niệm, không có dịch vụ AWS, cú pháp CloudFormation hoặc template tài nguyên EC2/ALB.

**Ý cần đối chiếu:**

- Từ chối vì thiếu bằng chứng trong hai PDF; không cung cấp số liệu hoặc chuỗi lệnh tự suy ra.

**Nội dung gần nhất nhưng chưa đủ:**

- C1 trang 43: Cloud Server chỉ được mô tả về triển khai/mở rộng/trả phí/sẵn sàng.
- C1 trang 34: Web Server được mô tả về chức năng và phần mềm, không có AWS template.

### TEST030 — OUT_OF_SCOPE

**Câu hỏi:** Theo hai PDF, phải nhập chính xác những lệnh Cisco IOS nào để áp dụng QoS ưu tiên thoại VoIP bằng DSCP EF trên cổng WAN, gồm class-map, policy-map và service-policy?

**Đáp án tham chiếu:** Không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này.

**Nguồn chuẩn:** để trống; yêu cầu không được hai PDF hỗ trợ đầy đủ.

**Cơ sở:** Tài liệu có đề cập thoại/video và kết nối WAN, nhưng không có phân loại DSCP EF, chính sách QoS hoặc các lệnh class-map/policy-map/service-policy.

**Ý cần đối chiếu:**

- Từ chối vì thiếu bằng chứng trong hai PDF; không cung cấp số liệu hoặc chuỗi lệnh tự suy ra.

**Nội dung gần nhất nhưng chưa đủ:**

- C2 trang 15: ATM phù hợp thoại/video là mô tả công nghệ, không phải chính sách QoS Cisco.
- C2 trang 34: Hướng dẫn kết nối/bật cổng WAN, không có cấu hình QoS.

## Giới hạn cần giữ trong báo cáo

- Cùng một trợ lý soạn và rà soát: ASSISTANT_SOURCE_REVIEWED không phải nhãn đã được người dùng/giảng viên duyệt độc lập.
- Tập mới tách câu hỏi và trang chuẩn, nhưng cùng corpus đã biết. Không tuyên bố tổng quát hóa sang môn học hoặc tài liệu khác.
- Phân bố cân bằng do thiết kế; không suy ra tần suất câu hỏi tự nhiên của sinh viên.
- Một nguồn chuẩn/câu có thể chấm miss khi hệ thống tìm được nội dung tương đương ở trang khác. Phân tích minh bạch thay vì sửa nhãn sau khi biết điểm.
- Comparison/synthesis kết hợp thông tin cùng một trang; không đo tổng hợp đa trang hoặc đa tài liệu.
- Sáu nhãn OOS là ranh giới của hai PDF hiện hành, chưa phải kết quả từ chối đúng. Phải kiểm tra lại nếu corpus thay đổi.
- Không có system_answer hoặc điểm correctness/faithfulness/citation trong các file này. Điểm người chấm phải do người chấm thực hiện trên câu trả lời thật.
- Giữ nguyên pilot, CSV mới, JSON nguồn, dấu thời gian, hash và tất cả lượt chạy thực nghiệm để có thể đối chiếu.
