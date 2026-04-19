# Parmak Sayma ve Balon Oyunu 🎈

Bu uygulama, MediaPipe yapay zeka kütüphanelerini kullanarak kameradan el hareketlerini algılar, parmak sayısını hesaplar ve ekrana o kadar sayıda etkileşimli, pastel renkli balonlar çıkarır.

## Özellikler
- **Gerçek Zamanlı El Takibi**: El eklemlerini hassas bir şekilde takip eder.
- **Derinlik Etkisi (Depth)**: Selfie Segmentation teknolojisi sayesinde balonlar senin arkanda uçuyormuş gibi görünür.
- **Akıllı Sayma**: Mesafe bazlı parmak sayma algoritması ile yüksek doğruluk sağlar.
- **Çocuk Dostu Tasarım**: Pastel renk paleti ve eğlenceli animasyonlar.

## Teknolojiler
- HTML5 / Vanilla CSS
- JavaScript (ES6+)
- [MediaPipe Tasks Vision](https://developers.google.com/mediapipe/solutions/vision/hand_landmarker)
- Canvas API

## Kurulum ve Yayınlama
Bu proje statik bir web uygulamasıdır. Herhangi bir sunucu kurulumu gerektirmez.

1. Dosyaları indirin.
2. `index.html` dosyasını tarayıcıda açın veya bir canlı sunucu (Live Server) kullanın.
3. Vercel veya Netlify gibi platformlara sadece bu klasörü yükleyerek anında yayına alabilirsiniz.

## Gizlilik Notu
Bu uygulama tamamen **istemci tarafında (browser-side)** çalışır. Kamera görüntüsü hiçbir sunucuya gönderilmez veya kaydedilmez. Tüm yapay zeka işlemleri yerel cihazınızda gerçekleştirilir.
