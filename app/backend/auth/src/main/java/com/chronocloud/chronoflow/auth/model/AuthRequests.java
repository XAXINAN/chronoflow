package com.chronocloud.chronoflow.auth.model;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;

public final class AuthRequests {
    private AuthRequests() {}
    public record OtpVerifyRequest(@NotNull @Size(min=6,max=32) String phone,
                            @NotNull @Size(min=4,max=10) String code,
                            @NotNull Boolean age_confirmed,
                            @NotNull @Size(min=1,max=32) String legal_policy_version) {}
    public record PasswordLoginRequest(@NotNull @Size(min=6,max=32) String phone,
                            @NotNull @Size(min=1,max=72) String password,
                            @NotNull Boolean age_confirmed,
                            @NotNull @Size(min=1,max=32) String legal_policy_version) {}
    public record OtpRequest(@NotNull @Size(min=6,max=32) String phone) {}
    public record PhoneChangeCodeRequest(@NotNull @Size(min=6,max=32) String phone,
                                         @NotNull @Pattern(regexp="current|new") String target) {}
    public record PhoneChangeVerifyRequest(@NotNull @Size(min=6,max=32) String phone,
                                   @NotNull @Size(min=4,max=10) String current_code,
                                   @NotNull @Size(min=4,max=10) String new_code) {}
    public record EmailCodeRequest(@NotNull @Size(min=5,max=322) String email) {}
    public record EmailCodeVerifyRequest(@NotNull @Size(min=5,max=322) String email,
                                  @NotNull @Size(min=4,max=10) String code) {}
    public record ConsentRequest(@NotNull @Size(min=1,max=32) String legal_policy_version,
                                 @NotNull Boolean age_confirmed,
                                 @NotNull OffsetDateTime accepted_at) {}
}
