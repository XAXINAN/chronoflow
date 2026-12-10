package com.chronocloud.chronoflow.auth.model;

import com.fasterxml.jackson.annotation.JsonAlias;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.Map;

public record RealNameRequest(@JsonAlias("real_name") @NotBlank @Size(min=2,max=40) String realName,
                            @JsonAlias("id_number") @NotNull @Size(min=18,max=18) String idNumber,
                            @JsonAlias("meta_info") @NotNull Map<String,Object> metaInfo) {}
