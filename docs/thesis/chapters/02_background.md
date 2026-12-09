# CHƯƠNG 2. CƠ SỞ LÝ THUYẾT VÀ CÔNG NGHỆ

## 2.1. Mô hình ngôn ngữ và yêu cầu có căn cứ

Mô hình ngôn ngữ mô tả khả năng xuất hiện của chuỗi token. Trong bài toán sinh tự hồi quy, mỗi token tiếp theo phụ thuộc vào phần đầu vào và các token đã sinh. Có thể viết khái quát xác suất chuỗi trả lời $y$, với câu hỏi $q$ và ngữ cảnh $C$, như sau:

$$
P(y\mid q,C)=\prod_{t=1}^{|y|}P(y_t\mid q,C,y_{<t}).
$$

Công thức diễn tả quá trình sinh văn bản có điều kiện, không phải xác suất nội dung đúng theo giáo trình. Một câu trôi chảy có thể được tạo ra khi ngữ cảnh thiếu, sai hoặc không được mô hình sử dụng đúng. Trong hệ thống hỏi đáp học tập, cần đánh giá cả nguồn đầu vào lẫn nội dung đầu ra thay vì xem khả năng tạo văn bản là tiêu chí duy nhất.

Transformer là một kiến trúc sử dụng cơ chế attention để xử lý các quan hệ trong chuỗi. Công trình của Vaswani và cộng sự trình bày mô hình dựa trên attention thay cho cấu trúc hồi quy hoặc tích chập trong thiết kế được khảo sát [1]. Đối với đề tài, ý nghĩa của nền tảng này là mô hình có thể biểu diễn quan hệ giữa các phần của đầu vào; luận văn không triển khai lại attention hoặc đánh giá lại kết quả dịch máy của công trình gốc.

Brown và cộng sự nghiên cứu khả năng thực hiện tác vụ từ mô tả hoặc một số ví dụ đặt trong ngữ cảnh, không cập nhật tham số cho mỗi tác vụ được thử theo cách few-shot của công trình [2]. Điều này giúp phân biệt hai thao tác thường bị nhầm: cung cấp tài liệu trong prompt là thay đầu vào suy luận; fine-tuning là thay tham số mô hình. Hệ thống trong đề tài thực hiện thao tác thứ nhất, không dùng câu hỏi nghiên cứu để huấn luyện lại LLM.

Một prompt hỏi đáp của ứng dụng gồm chỉ dẫn hệ thống, câu hỏi và bằng chứng. Chỉ dẫn yêu cầu trả lời trong phạm vi bằng chứng, nêu thiếu thông tin và gắn định danh nguồn. Các yêu cầu này là ràng buộc hành vi được diễn đạt cho mô hình, không phải bằng chứng rằng mô hình luôn tuân thủ. Vì vậy, những điều có thể kiểm tra bằng chương trình, như nguồn có thuộc context hay không, được xác minh bên ngoài LLM.

## 2.2. Biểu diễn văn bản bằng embedding

Embedding là ánh xạ văn bản thành vector số có số chiều cố định. Trong tìm kiếm ngữ nghĩa, câu hỏi và đoạn tài liệu được đưa vào cùng không gian biểu diễn; hệ thống so sánh vector để chọn ứng viên liên quan. Khác với việc chỉ khớp chuỗi ký tự, biểu diễn này cho phép các cách diễn đạt khác nhau có thể ở gần nhau. Khả năng đó còn phụ thuộc mô hình và dữ liệu, nên không thể xem mọi cặp đồng nghĩa đều được tìm đúng.

Sentence-BERT của Reimers và Gurevych tạo biểu diễn câu để có thể so sánh trực tiếp, sử dụng cấu trúc siamese và triplet trong phương pháp huấn luyện được trình bày [5]. Hướng tiếp cận này phù hợp về mặt kiến trúc với việc tính embedding tài liệu trước rồi chỉ mã hóa câu hỏi khi tìm kiếm. Đề tài sử dụng thư viện và mô hình có sẵn; không tái tạo tập huấn luyện hoặc kết quả đánh giá của Sentence-BERT.

Với học liệu tiếng Việt có thuật ngữ tiếng Anh, biểu diễn đa ngôn ngữ là lựa chọn phù hợp để khảo sát. Reimers và Gurevych nghiên cứu cách mở rộng embedding đơn ngữ bằng knowledge distillation, hướng các câu dịch tương ứng tới biểu diễn tương thích [6]. Công trình cung cấp cơ sở cho việc sử dụng không gian đa ngôn ngữ, nhưng chất lượng trên hai PDF của đề tài vẫn cần được đo riêng. Tên mô hình và phiên bản môi trường phải được lưu cùng thực nghiệm.

Ứng dụng mặc định dùng `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`, chuẩn hóa L2 cho vector và dùng cùng provider cho câu hỏi, tài liệu. Vector đã được kiểm tra tại môi trường dự án có 384 chiều. Số chiều bằng nhau chỉ là điều kiện cần về cấu trúc: hai mô hình khác nhau có thể cùng số chiều nhưng tạo ra các không gian không tương thích. Vì vậy, đổi mô hình embedding đòi hỏi lập lại chỉ mục, không thể tiếp tục tìm trên vector cũ một cách hợp lệ.

## 2.3. Độ tương đồng cosine và truy xuất đoạn

Cho hai vector khác vector không $u,v\in\mathbb{R}^d$, độ tương đồng cosine được xác định bởi:

$$
\operatorname{cos}(u,v)=\frac{u\cdot v}{\lVert u\rVert_2\lVert v\rVert_2}.
$$

Cosine nằm trong đoạn $[-1,1]$; giá trị lớn hơn thể hiện hướng vector gần nhau hơn theo phép đo này. Với vector đã chuẩn hóa L2, mẫu số bằng 1 về mặt lý thuyết. Khoảng cách cosine là $d_{\cos}=1-\operatorname{cos}(u,v)$, nên chiều “tốt hơn” của distance và similarity ngược nhau. Tài liệu Chroma mô tả lựa chọn cosine theo quan hệ này [10]. Adapter của đề tài chuyển distance thành `score = clamp(1 − distance, −1, 1)` để public interface thống nhất: score càng cao càng liên quan.

Điểm 0,7 không có nghĩa câu trả lời đúng với xác suất 70%. Nó cũng không chứng minh đoạn nguồn chứa đủ đáp án: hai đoạn cùng chủ đề có thể gần nhau nhưng thiếu chi tiết đang hỏi. Ngưỡng score giúp loại ứng viên yếu theo cấu hình, song không thay thế kiểm tra đáp án. Ngưỡng 0,3 của ứng dụng là điểm xuất phát vận hành, không phải một hằng số đúng cho mọi corpus.

Truy xuất Top K lấy tối đa K đoạn có thứ tự theo kết quả tìm kiếm. K nhỏ có thể bỏ lỡ bằng chứng ở các trang sau; K lớn có thể đưa thêm nội dung không liên quan, trùng lặp và làm prompt dài hơn. DPR của Karpukhin và cộng sự nghiên cứu truy xuất đoạn bằng biểu diễn dày với cấu trúc dual encoder [4]. Đề tài tiếp nhận ý tưởng tổ chức câu hỏi và đoạn thành vector để tìm kiếm; không triển khai lại bộ DPR được huấn luyện trong bài báo và không dùng kết quả benchmark của DPR làm số liệu cho ứng dụng.

Chia đoạn cũng ảnh hưởng trực tiếp đến truy xuất. Đoạn quá ngắn dễ tách định nghĩa khỏi phần giải thích; đoạn quá dài chứa nhiều chủ đề và tiêu tốn ngữ cảnh. Overlap giữ một phần nội dung giữa hai cửa sổ kế tiếp nhằm giảm việc cắt mất quan hệ ở ranh giới. Trong đề tài, kích thước và overlap đo bằng số ký tự Python, không phải token. Do đó, cấu hình 500/100 được hiểu là tối đa 500 ký tự và chồng lấn 100 ký tự trong cùng trang, không thể so trực tiếp với công trình dùng 500 token. Để khắc phục hiện tượng đoạn văn ở trang sau bị mất tiêu đề chương hoặc mục đã mở đầu ở trang trước, hệ thống bổ sung cơ chế chia đoạn nhận biết đề mục (*Heading-aware Chunking*), gắn nhãn đường dẫn `[Đề mục: Chương > Mục]` vào đầu trang/đoạn kế thừa mà không làm thay đổi số trang vật lý hay snapshot nguồn gốc.

Bên cạnh truy xuất vector dày (*dense vector*), học liệu kỹ thuật chứa nhiều mã lệnh, ký hiệu giao thức và từ viết tắt chính xác (như `BCNF`, `OSPF`, `copy running-config startup-config`) rất phù hợp với mô hình xếp hạng từ vựng xác suất BM25 của Robertson và Zaragoza [14]. Khi bật chế độ truy xuất lai (*Hybrid Search*), hệ thống kết hợp danh sách ứng viên từ nhánh vector cosine và nhánh BM25 bằng thuật toán hợp nhất thứ hạng nghịch đảo (*Reciprocal Rank Fusion — RRF*) của Cormack và cộng sự [13] với hằng số làm trơn $k=60$:

$$
\operatorname{RRF}(d)=\sum_{r\in\{\text{vector},\text{bm25}\}}\frac{1}{60+\operatorname{rank}_r(d)}.
$$

Sau bước hợp nhất RRF, một tầng xếp hạng lại giai đoạn hai (*Second-stage Reranker*) có thể đánh giá sâu cặp $(q, d)$ dựa trên độ bao phủ IDF của thuật ngữ miền chuyên môn, cụm từ liền kề, ký hiệu kỹ thuật và sự khớp đề mục (hoặc mô hình thần kinh `CrossEncoder` khi được cấu hình), giúp đẩy đoạn chứa định nghĩa/thông số chính xác lên hạng đầu mà vẫn giữ nguyên giá trị cosine thật trong trường `RetrievedChunk.score`.

## 2.4. RAG và lựa chọn triển khai của đề tài

Lewis và cộng sự giới thiệu mô hình kết hợp bộ nhớ tham số với kho tri thức truy xuất được, nghiên cứu các biến thể điều kiện hóa theo đoạn và tinh chỉnh cho tác vụ tri thức [3]. Hệ thống trong luận văn dùng nghĩa ứng dụng của RAG: tìm đoạn liên quan, ghép vào prompt rồi gọi LLM có sẵn. Nó không huấn luyện chung retriever và generator, không biên duyên hóa xác suất trên tài liệu ẩn như mô hình gốc, và không được xem là bản tái lập thí nghiệm của Lewis.

Quy trình khái quát của đề tài có hai thời điểm. Khi tiếp nhận tài liệu, hệ thống chuẩn bị chỉ mục để tái sử dụng. Khi có câu hỏi, nó chỉ truy xuất trong tập được phép, tạo ngữ cảnh hữu hạn và sinh câu trả lời. Thay tài liệu vì thế không bắt buộc thay tham số LLM; tuy nhiên, tài liệu mới chỉ có tác dụng sau khi lập chỉ mục thành công. Tính cập nhật của ứng dụng phụ thuộc trạng thái dữ liệu thực tế, không đến từ tên gọi RAG.

```mermaid
flowchart LR
    P[PDF có văn bản] --> X[Trích xuất theo trang]
    X --> C[Làm sạch và chia đoạn]
    C --> E[Embedding tài liệu]
    E --> V[Chỉ mục vector]
    Q[Câu hỏi trong phạm vi cho phép] --> QE[Embedding câu hỏi]
    QE --> R[Truy xuất đoạn]
    V --> R
    R --> S[Chọn ngữ cảnh và tạo prompt]
    S --> L[LLM đã có]
    L --> A[Câu trả lời và kiểm tra nguồn]
```

*Hình 2.1. Luồng RAG ở mức khái niệm; bước xác thực nghiệp vụ được mô tả tại Chương 3.*

RAG tạo cơ hội đối chiếu nội dung với nguồn nhưng không loại bỏ mọi sai sót. Nguồn có thể thiếu đáp án; nguồn đúng có thể bị cắt mất phần cần thiết; mô hình có thể suy diễn quá phần đã cung cấp. Liu và cộng sự cho thấy vị trí của thông tin trong ngữ cảnh dài có thể làm thay đổi kết quả trên các tác vụ được khảo sát, kể cả khi mô hình chấp nhận ngữ cảnh dài [7]. Đây là động cơ để kiểm soát cách chọn và sắp bằng chứng, không phải kết luận rằng mọi LLM hiện tại đều mắc lỗi với cùng mức độ.

Đối với yêu cầu tóm tắt toàn tài liệu, ngữ cảnh cần có độ bao phủ khác câu hỏi cụ thể. Ứng dụng chọn đọc toàn bộ phần văn bản đã lập chỉ mục trong giới hạn cho phép, sắp theo tài liệu và trang. Nếu vượt giới hạn, nó yêu cầu thu hẹp phạm vi trước khi gọi LLM. Thiết kế này tránh gọi một tập vài trang là toàn bộ nội dung, nhưng vẫn chưa xử lý được nội dung chỉ có trong hình ảnh hoặc các PDF quá lớn.

## 2.5. Nguồn trích dẫn và chất lượng câu trả lời

Một trích dẫn có ít nhất ba lớp kiểm tra. Lớp thứ nhất là cú pháp: liên kết có được đọc như một liên kết thực sự hay chỉ xuất hiện trong đoạn mã? Lớp thứ hai là định danh: chunk ID có thuộc bằng chứng đã gửi cho mô hình và tài liệu được phép hay không? Lớp thứ ba là ngữ nghĩa: đoạn nguồn có hỗ trợ khẳng định đang được dẫn không? Hai lớp đầu có thể kiểm tra bằng chương trình; lớp cuối cần rubric và đối chiếu nội dung.

CommonMark phân biệt liên kết, ảnh, code và các dạng tham chiếu liên kết [12]. Ứng dụng dùng parser để nhận liên kết `source:chunk_id`, thay vì chỉ tìm chuỗi bằng biểu thức chính quy. Nguồn hợp lệ về định danh chưa đồng nghĩa đúng về ngữ nghĩa. Chẳng hạn, một chunk có thật tại đúng trang nhưng chỉ chứa tiêu đề không đủ chứng minh lời giải chi tiết gắn với nó.

Ba tiêu chí nội dung được tách riêng: correctness là mức đáp ứng đúng câu hỏi theo đáp án tham chiếu; faithfulness là mức bám bằng chứng đã dùng; citation là mức nguồn hỗ trợ và được gắn thích hợp. Thang 0–2 cho từng tiêu chí giúp ghi nhận sai, một phần và đầy đủ, nhưng cần người chấm theo hướng dẫn nhất quán. Ô chưa chấm là thiếu dữ liệu, không tự quy thành 0. Đáp án tham chiếu do trợ lý hỗ trợ soạn hoặc nhãn chưa được duyệt độc lập phải được nhận diện đúng nguồn gốc khi thảo luận độ tin cậy.

## 2.6. Chỉ số đánh giá truy xuất

Gọi $Q_{in}$ là tập câu trong phạm vi được chấm truy xuất, $n=|Q_{in}|$. Với câu $q_i$, một kết quả được coi là đúng nguồn khi đồng thời khớp `expected_document_id` và `expected_page_number`. Thứ hạng $r_i$ là vị trí đầu tiên khớp trong danh sách trả về. Tên file không được dùng thay UUID để xác định đúng nguồn. Nếu không có nguồn khớp trong K kết quả đã quan sát, quy ước $r_i=\infty$ tại cutoff đó.

$$
\operatorname{Hit@K}=\frac{1}{n}\sum_{i=1}^{n}\mathbf{1}[r_i\leq K],
\qquad
\operatorname{MRR@K}=\frac{1}{n}\sum_{i=1}^{n}
\begin{cases}
1/r_i,&r_i\leq K,\\
0,&r_i>K.
\end{cases}
$$

Hit@K đo tỷ lệ câu tìm thấy ít nhất một đoạn tại nguồn chuẩn trong K vị trí. MRR@K thưởng nhiều hơn khi nguồn đó xuất hiện sớm. Ví dụ minh họa không phải số đo nghiên cứu: ba câu có nguồn đúng ở hạng 1, hạng 3 và không xuất hiện trong Top 5 sẽ có Hit@5 bằng $2/3$, MRR@5 bằng $(1+1/3+0)/3$. Khi chỉ lấy Top 3, không thể khẳng định Hit@5; trường chưa đo phải để trống hoặc `null`.

Các chỉ số trên dùng một trang tham chiếu làm đích. Câu tổng hợp có thể cần thêm trang khác, nên tìm được trang chuẩn chưa xác nhận đủ toàn bộ bằng chứng. Ngược lại, một đoạn ở trang khác có thể chứa đáp án tương đương nhưng không được đếm đúng theo quy tắc hiện tại. Phân tích lỗi phải đọc lại trường hợp cụ thể, không suy ra nguyên nhân chỉ từ loại câu hỏi.

Câu ngoài phạm vi không có trang chuẩn nên bị loại khỏi mẫu số Hit/MRR; thời gian truy xuất vẫn có thể đo cho chúng. Tỷ lệ từ chối ngoài phạm vi là số câu trả đúng thông báo từ chối theo quy tắc chia cho số câu ngoài phạm vi được chạy. Cần xem thêm các câu trong phạm vi bị từ chối nhầm. Độ trễ phải ghi rõ đo retrieval hay toàn bộ generation, khởi động nguội hay đã tải model, vì đây là các phép đo khác nhau.

## 2.7. Công nghệ và vai trò trong hệ thống

FastAPI hỗ trợ khai báo API dựa trên kiểu dữ liệu, tài liệu OpenAPI và cơ chế dependency injection [8]. Trong đề tài, các đặc điểm này được dùng để tách xác thực, service và provider khỏi router. PyMuPDF cung cấp khả năng trích xuất văn bản PDF [9]; ứng dụng chọn đọc từng trang để giữ quan hệ với vị trí gốc, không coi văn bản trích được là bản sao hoàn hảo của bố cục hiển thị.

Chroma giữ vector, text và metadata tìm kiếm; PostgreSQL giữ tài khoản, học liệu, hội thoại và nguồn lịch sử. Việc tách hai kho tương ứng hai kiểu truy vấn: tìm theo độ gần vector và truy vấn nghiệp vụ có khóa ngoại. Gemini API cung cấp giao diện sinh văn bản có cấu hình [11]; adapter của ứng dụng che giấu khác biệt giao tiếp phía sau `LLMProvider`. Nhà cung cấp, tên model và ngân sách đầu ra là điều kiện thực nghiệm, không phải các giá trị bất biến của kiến trúc.

React và TypeScript tổ chức giao diện theo trang, thành phần và kiểu dữ liệu trả về. Trong bối cảnh luận văn, vai trò của giao diện là giúp chọn đúng phạm vi, hiểu trạng thái xử lý, đọc câu trả lời và mở bằng chứng. Việc hoàn thiện màn hình không tự chứng minh chất lượng học thuật của nội dung; nó tạo điều kiện để con người kiểm tra và ghi nhận vấn đề một cách rõ ràng hơn.

## 2.8. Định vị đề tài so với các hướng nghiên cứu liên quan

Bảng dưới đối chiếu ý tưởng phương pháp với phạm vi hiện thực, không so sánh điểm benchmark. Đề tài sử dụng mô hình có sẵn và một corpus riêng, nên không lấy kết quả được công bố trong bài báo làm số liệu của ứng dụng.

| Công trình / hướng tiếp cận | Ý tưởng liên quan | Cách tiếp nhận trong đề tài | Ranh giới kết luận |
| --- | --- | --- | --- |
| Sentence-BERT và embedding đa ngôn ngữ [5], [6] | Biểu diễn câu để so sánh trong không gian vector | Mã hóa trước các đoạn, mã hóa câu hỏi khi tìm kiếm bằng model đa ngôn ngữ có sẵn | Không huấn luyện lại, không tái tạo benchmark trong bài báo |
| Dense Passage Retrieval [4] | Truy xuất đoạn bằng biểu diễn dày của câu hỏi và nguồn | Tổ chức chỉ mục vector và truy vấn ngữ nghĩa | Không cài đặt lại hoặc huấn luyện bộ DPR của tác giả |
| Retrieval-Augmented Generation [3] | Kết hợp bằng chứng truy xuất với mô hình sinh | Điều phối Retriever → context → LLM qua interface độc lập | Pipeline ứng dụng giản lược; không tái hiện toàn bộ cách huấn luyện RAG trong bài gốc |
| Lost in the Middle [7] | Khảo sát ảnh hưởng vị trí bằng chứng trong ngữ cảnh dài | Giới hạn và chọn ngữ cảnh; tách QA cụ thể với tóm tắt toàn tài liệu | Không tự suy ra mức suy giảm của Gemini trên corpus hiện tại |
| BM25 và hợp nhất thứ hạng RRF [13], [14] | Kết hợp khớp từ khóa chính xác với tương đồng ngữ nghĩa và xếp hạng lại ứng viên | Cài đặt BM25 cục bộ theo phạm vi quyền, hợp nhất RRF ($k=60$) và tầng `Reranker` giai đoạn hai; đối chứng định lượng bằng `RetrievalComparisonV2Runner` | Đánh giá trong phạm vi corpus học liệu đã xác minh hash; không ngoại suy thành benchmark đa miền |

Giá trị riêng của ứng dụng là giữ định danh và trang PDF/đoạn Word xuyên pipeline, kiểm tra nguồn trước khi lưu, áp dụng phạm vi quyền đến cấp lớp học phần, hỗ trợ tự ôn tập chủ động gắn nguồn và gắn kết quả thực nghiệm với snapshot có thể đối chiếu độc lập.
