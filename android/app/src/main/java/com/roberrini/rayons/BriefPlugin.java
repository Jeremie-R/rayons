package com.roberrini.rayons;

import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.genai.common.DownloadCallback;
import com.google.mlkit.genai.common.FeatureStatus;
import com.google.mlkit.genai.common.GenAiException;
import com.google.mlkit.genai.prompt.GenerateContentRequest;
import com.google.mlkit.genai.prompt.GenerateContentResponse;
import com.google.mlkit.genai.prompt.Generation;
import com.google.mlkit.genai.prompt.TextPart;
import com.google.mlkit.genai.prompt.java.GenerativeModelFutures;
import com.google.mlkit.genai.summarization.Summarization;
import com.google.mlkit.genai.summarization.SummarizationRequest;
import com.google.mlkit.genai.summarization.Summarizer;
import com.google.mlkit.genai.summarization.SummarizerOptions;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * "Top of mind" on the phone (src/lib/brief.ts): Gemini Nano through ML Kit, on the device.
 * The Prompt API is asked what's going on (with instructions); where it isn't available the
 * plain summarizer is the fallback. Phones with neither (older or cheaper ones, unlocked
 * bootloaders) say "unsupported", and the home page shows nothing. Nothing leaves the phone.
 */
@CapacitorPlugin(name = "RayonsBrief")
public class BriefPlugin extends Plugin {

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private Summarizer summarizer;
    private GenerativeModelFutures model;

    private synchronized GenerativeModelFutures model() {
        if (model == null) model = GenerativeModelFutures.from(Generation.INSTANCE.getClient());
        return model;
    }

    /** The Prompt API's status, or UNAVAILABLE when it isn't on this phone at all. */
    private int promptStatus() {
        try {
            return model().checkStatus().get();
        } catch (Throwable error) {
            Log.i("RayonsBrief", "No Prompt API here", error);
            return FeatureStatus.UNAVAILABLE;
        }
    }

    private synchronized Summarizer summarizer() {
        if (summarizer == null) {
            SummarizerOptions options = SummarizerOptions.builder(getContext())
                .setInputType(SummarizerOptions.InputType.ARTICLE)
                .setOutputType(SummarizerOptions.OutputType.THREE_BULLETS)
                .setLanguage(SummarizerOptions.Language.ENGLISH)
                .setLongInputAutoTruncationEnabled(true)
                .build();
            summarizer = Summarization.getClient(options);
        }
        return summarizer;
    }

    private static String name(int status) {
        if (status == FeatureStatus.AVAILABLE) return "available";
        if (status == FeatureStatus.DOWNLOADING) return "downloading";
        if (status == FeatureStatus.DOWNLOADABLE) return "downloadable";
        return "unsupported";
    }

    @PluginMethod
    public void availability(PluginCall call) {
        worker.execute(() -> {
            JSObject result = new JSObject();
            int prompt = promptStatus();
            result.put("prompt", prompt != FeatureStatus.UNAVAILABLE);
            if (prompt != FeatureStatus.UNAVAILABLE) {
                result.put("status", name(prompt));
            } else {
                try {
                    result.put("status", name(summarizer().checkFeatureStatus().get()));
                } catch (Throwable error) {
                    // No AICore, an unsupported phone, or anything else: nothing to show.
                    result.put("status", "unsupported");
                }
            }
            call.resolve(result);
        });
    }

    /** Asks Gemini Nano: the instructions and the material in one prompt. */
    @PluginMethod
    public void prompt(PluginCall call) {
        String text = call.getString("text", "");
        worker.execute(() -> {
            try {
                GenerateContentRequest.Builder request = new GenerateContentRequest.Builder(new TextPart(text));
                request.setTemperature(0.3f);
                request.setTopK(16);
                GenerateContentResponse response = model().generateContent(request.build()).get();
                String answer = response.getCandidates().get(0).getText();
                Log.i("RayonsBrief", "Answer: " + (answer == null ? "null" : answer.length() + " characters"));
                JSObject result = new JSObject();
                result.put("text", answer == null ? "" : answer);
                call.resolve(result);
            } catch (Throwable error) {
                Throwable cause = error.getCause() != null ? error.getCause() : error;
                Log.w("RayonsBrief", "Prompt failed", cause);
                call.reject(cause.getMessage() != null ? cause.getMessage() : cause.getClass().getSimpleName(), cause instanceof Exception ? (Exception) cause : null);
            }
        });
    }

    @PluginMethod
    public void download(PluginCall call) {
        worker.execute(() -> {
            try {
                if (promptStatus() != FeatureStatus.UNAVAILABLE) {
                    model().download(progress(call));
                    return;
                }
                summarizer().downloadFeature(
                    new DownloadCallback() {
                        private long total = 0;

                        @Override
                        public void onDownloadStarted(long bytesToDownload) {
                            total = bytesToDownload;
                        }

                        @Override
                        public void onDownloadProgress(long totalBytesDownloaded) {
                            if (total <= 0) return;
                            JSObject data = new JSObject();
                            data.put("fraction", Math.min(1.0, (double) totalBytesDownloaded / total));
                            notifyListeners("progress", data);
                        }

                        @Override
                        public void onDownloadCompleted() {
                            call.resolve();
                        }

                        @Override
                        public void onDownloadFailed(GenAiException error) {
                            call.reject("The model didn't download", error);
                        }
                    }
                );
            } catch (Throwable error) {
                call.reject("The model can't be downloaded here", error instanceof Exception ? (Exception) error : null);
            }
        });
    }

    @PluginMethod
    public void summarize(PluginCall call) {
        String text = call.getString("text", "");
        // The summarizer wants an article of a few hundred characters at least: a quiet day is
        // too short for it, and the app shows a plain digest instead.
        if (text == null || text.length() < 400) {
            Log.i("RayonsBrief", "Too short to summarise: " + (text == null ? 0 : text.length()) + " characters");
            JSObject empty = new JSObject();
            empty.put("summary", "");
            empty.put("reason", "short");
            call.resolve(empty);
            return;
        }
        worker.execute(() -> {
            try {
                String summary = summarizer().runInference(SummarizationRequest.builder(text).build()).get().getSummary();
                Log.i("RayonsBrief", "Summary: " + (summary == null ? "null" : summary.length() + " characters"));
                JSObject result = new JSObject();
                result.put("summary", summary == null ? "" : summary);
                if (summary == null || summary.trim().isEmpty()) result.put("reason", "empty");
                call.resolve(result);
            } catch (Throwable error) {
                Throwable cause = error.getCause() != null ? error.getCause() : error;
                Log.w("RayonsBrief", "Summary failed", cause);
                call.reject(cause.getMessage() != null ? cause.getMessage() : cause.getClass().getSimpleName(), cause instanceof Exception ? (Exception) cause : null);
            }
        });
    }

    /** Download progress to the page, and the call settled at the end. */
    private DownloadCallback progress(PluginCall call) {
        return new DownloadCallback() {
            private long total = 0;

            @Override
            public void onDownloadStarted(long bytesToDownload) {
                total = bytesToDownload;
            }

            @Override
            public void onDownloadProgress(long totalBytesDownloaded) {
                if (total <= 0) return;
                JSObject data = new JSObject();
                data.put("fraction", Math.min(1.0, (double) totalBytesDownloaded / total));
                notifyListeners("progress", data);
            }

            @Override
            public void onDownloadCompleted() {
                call.resolve();
            }

            @Override
            public void onDownloadFailed(GenAiException error) {
                call.reject("The model didn't download", error);
            }
        };
    }

    @Override
    protected void handleOnDestroy() {
        if (summarizer != null) summarizer.close();
        worker.shutdown();
    }
}
